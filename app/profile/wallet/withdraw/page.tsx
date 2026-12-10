'use client'
import { Button } from "@/components/Button";
import { DrawerModal } from "@/components/DrawerModal";
import { PageLayout } from "@/components/PageLayout";
import { SheetHeader } from "@/components/SheetHeader";
import { CheckIcon } from "@heroicons/react/24/solid";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "@/redux/store";
import { PartialUpdateUser } from "@/redux/authSlice";
import { showToast } from "@/redux/toastSlice";
import useAuth from "@/hooks/useAuth";

const MIN_WITHDRAWAL = 100;

type Bank = { name: string; code: string };

/**
 * The Paystack bank for a typed name: "Opay" -> "OPay Digital Services Limited (OPay)".
 * Exact name, then a name in brackets, then the shortest name starting with it.
 */
function matchBank(typed: string, banks: Bank[]): Bank | null {
    const q = typed.trim().toLowerCase();
    if (!q) return null;
    return (
        banks.find((b) => b.name.toLowerCase() === q) ??
        banks.find((b) => b.name.toLowerCase().includes(`(${q})`)) ??
        banks
            .filter((b) => b.name.toLowerCase().startsWith(q))
            .sort((a, b) => a.name.length - b.name.length)[0] ??
        null
    );
}

const naira = (n: number) =>
    `₦${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const inputClass =
    "w-full px-4 py-3 border border-gray-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#111827]";

const Withdraw = () => {
    const dispatch = useDispatch();
    const { checkSession } = useAuth();
    const { user } = useSelector((state: RootState) => state.auth);
    const balance = Number(user?.cash_balance ?? 0);

    const [amount, setAmount] = useState("");
    const [banks, setBanks] = useState<Bank[]>([]);
    const [banksError, setBanksError] = useState("");
    const [bankInput, setBankInput] = useState("");
    const [accountNumber, setAccountNumber] = useState("");
    const [accountName, setAccountName] = useState("");
    const [resolving, setResolving] = useState(false);
    const [resolveError, setResolveError] = useState("");

    const [confirmOpen, setConfirmOpen] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [successOpen, setSuccessOpen] = useState(false);

    useEffect(() => {
        checkSession(false);
        fetch("/api/wallet/banks")
            .then((r) => r.json())
            .then((d) => (d.banks ? setBanks(d.banks) : setBanksError(d.error || "Could not load banks.")))
            .catch(() => setBanksError("Could not load banks."));
    }, []);

    // The account name comes from the bank, once the bank and all 10 digits are in
    const bank = matchBank(bankInput, banks);
    const bankCode = bank?.code ?? "";

    useEffect(() => {
        setResolveError("");
        if (!bankCode || accountNumber.length !== 10) return;
        let cancelled = false;
        setResolving(true);
        fetch("/api/wallet/resolve-account", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bank_code: bankCode, account_number: accountNumber }),
        })
            .then((r) => r.json())
            .then((d) => {
                if (cancelled) return;
                if (d.account_name) setAccountName(d.account_name);
                else setResolveError(d.error || "We could not find this account.");
            })
            .catch(() => !cancelled && setResolveError("We could not find this account."))
            .finally(() => !cancelled && setResolving(false));
        return () => { cancelled = true; };
    }, [bankCode, accountNumber]);

    const numericAmount = Number(amount);
    const amountError =
        amount === "" ? "" :
        !Number.isFinite(numericAmount) || numericAmount < MIN_WITHDRAWAL ? `Minimum withdrawal is ₦${MIN_WITHDRAWAL}` :
        numericAmount > balance ? "Amount is more than your available balance" : "";
    const bankName = bankInput.trim();
    const bankError = bankName && banks.length && !bank ? "We don't recognise this bank. Pick one from the list." : "";
    const valid =
        amount !== "" && !amountError && !!bankCode && accountNumber.length === 10 && !!accountName.trim() && !resolveError && !resolving;

    const confirmWithdrawal = async () => {
        if (confirming) return;
        setConfirming(true);
        try {
            const res = await fetch("/api/wallet/withdraw", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ amount: numericAmount, bank_code: bankCode, account_number: accountNumber }),
            });
            const data = await res.json();
            if (typeof data.balance === "number") dispatch(PartialUpdateUser({ cash_balance: data.balance }));
            if (!res.ok) {
                dispatch(showToast({ type: "error", message: data.error || "Withdrawal failed. Please try again." }));
                setConfirmOpen(false);
                return;
            }
            setConfirmOpen(false);
            setSuccessOpen(true);
        } catch {
            dispatch(showToast({ type: "error", message: "Something went wrong. Please try again." }));
        } finally {
            setConfirming(false);
        }
    };

    const done = () => {
        setSuccessOpen(false);
        setAmount(""); // bank and account details stay filled
    };

    return (
        <PageLayout pageTitle="Withdraw" className="px-4 bg-[#f5f5f5]">
            <div className="flex flex-col gap-5 pt-4 pb-24">
                <div className="bg-white rounded-2xl border border-gray-100 p-5">
                    <p className="text-sm text-gray-500 font-medium">Available Balance</p>
                    <p className="text-3xl font-extrabold text-[#111827] mt-1">{naira(balance)}</p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-100 p-5 flex flex-col gap-5">
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Amount</label>
                        <div className="relative">
                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500">₦</span>
                            <input
                                type="text"
                                inputMode="decimal"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                                placeholder="0.00"
                                className={`${inputClass} pl-9`}
                            />
                        </div>
                        {amountError ? (
                            <span className="text-red-500 text-sm mt-1 block">{amountError}</span>
                        ) : (
                            <span className="text-gray-400 text-sm mt-1 block">Minimum withdrawal: ₦{MIN_WITHDRAWAL}</span>
                        )}
                    </div>

                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Bank Name</label>
                        <input
                            type="text"
                            list="withdraw-banks"
                            autoComplete="off"
                            value={bankInput}
                            onChange={(e) => setBankInput(e.target.value)}
                            placeholder="Enter bank name"
                            className={inputClass}
                        />
                        {/* Suggestions while typing; the bank is matched from the Paystack list */}
                        <datalist id="withdraw-banks">
                            {banks.map((b) => <option key={b.code} value={b.name} />)}
                        </datalist>
                        {(banksError || bankError) && <span className="text-red-500 text-sm mt-1 block">{banksError || bankError}</span>}
                    </div>

                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Account Number</label>
                        <input
                            type="text"
                            inputMode="numeric"
                            maxLength={10}
                            value={accountNumber}
                            onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
                            placeholder="Enter 10-digit account number"
                            className={inputClass}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Account Name</label>
                        <input
                            type="text"
                            autoComplete="name"
                            value={accountName}
                            onChange={(e) => setAccountName(e.target.value)}
                            placeholder="Enter account name"
                            className={inputClass}
                        />
                        {resolving ? (
                            <span className="text-gray-400 text-sm mt-1 block">Checking account...</span>
                        ) : resolveError ? (
                            <span className="text-red-500 text-sm mt-1 block">{resolveError}</span>
                        ) : null}
                    </div>
                </div>
            </div>

            {/* Sticky Withdraw button */}
            <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-white border-t border-gray-200 p-4">
                <button
                    disabled={!valid}
                    onClick={() => setConfirmOpen(true)}
                    className={`w-full rounded-full py-3.5 text-sm font-bold text-white duration-100 ${
                        valid ? "bg-black active:bg-black/70" : "bg-gray-300"
                    }`}
                >
                    Withdraw
                </button>
            </div>

            {/* Confirm */}
            <DrawerModal isActive={confirmOpen} setIsActive={(v) => !confirming && setConfirmOpen(v)} zIndexClass="z-30">
                <SheetHeader title="Confirm withdrawal" onClose={() => !confirming && setConfirmOpen(false)} />
                <div className="flex flex-col gap-3 text-sm mb-8">
                    {[
                        ["Amount", naira(numericAmount || 0)],
                        ["Bank", bankName],
                        ["Account Number", accountNumber],
                        ["Account Name", accountName],
                    ].map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-4">
                            <span className="text-gray-500">{label}</span>
                            <span className="font-semibold text-gray-900 text-right">{value}</span>
                        </div>
                    ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <Button text="Cancel" bordered classname="w-full" onClick={() => !confirming && setConfirmOpen(false)} />
                    <Button text={confirming ? "Confirming..." : "Confirm"} classname="w-full" onClick={() => void confirmWithdrawal()} />
                </div>
            </DrawerModal>

            {/* Success */}
            <DrawerModal isActive={successOpen} setIsActive={(v) => (v ? setSuccessOpen(true) : done())} zIndexClass="z-30">
                <div className="flex flex-col items-center text-center">
                    <div className="size-16 rounded-full bg-green-600 flex items-center justify-center mb-4">
                        <CheckIcon className="size-9 text-white" />
                    </div>
                    <h2 className="text-xl font-bold text-gray-900 mb-8">Withdrawal successful</h2>
                    <Button text="Done" classname="w-full" onClick={done} />
                </div>
            </DrawerModal>
        </PageLayout>
    );
}

export default Withdraw;
