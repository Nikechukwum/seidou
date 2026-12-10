'use client'
import { Button } from "@/components/Button";
import { DrawerModal } from "@/components/DrawerModal";
import { PageLayout } from "@/components/PageLayout";
import { SheetHeader } from "@/components/SheetHeader";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { showToast } from "@/redux/toastSlice";
import useAuth from "@/hooks/useAuth";
import { AIRTIME_NETWORKS, AirtimeNetwork, airtimeNetworkName } from "@/lib/vtuNumbers";

const MIN_AMOUNT = 100;
const CHIPS = [100, 500, 1000, 5000];

const naira = (n: number) =>
    `₦${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const inputClass =
    "w-full px-4 py-3 border border-gray-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#111827]";

const STEPS = [
    "Buy voucher & load it on your SIM",
    "Transfer airtime to our number",
    "Confirm & deposit",
];

const FundWithAirtime = () => {
    const router = useRouter();
    const dispatch = useDispatch();
    const { checkSession } = useAuth();

    const [network, setNetwork] = useState<AirtimeNetwork | null>(null);
    const [amount, setAmount] = useState("");
    const [senderNumber, setSenderNumber] = useState("");
    const [saving, setSaving] = useState(false);
    const [receipt, setReceipt] = useState<{ network: string; amount: number; sender: string } | null>(null);
    const [receivedOpen, setReceivedOpen] = useState(false);
    const [infoOpen, setInfoOpen] = useState(false);
    // The number VTUAfrica assigns for the selected network
    const [vtuNumber, setVtuNumber] = useState<string | null>(null);
    const [numberLoading, setNumberLoading] = useState(false);
    const [numberError, setNumberError] = useState("");

    useEffect(() => {
        checkSession(false);
    }, []);

    useEffect(() => {
        setVtuNumber(null);
        setNumberError("");
        if (!network) return;
        let cancelled = false;
        setNumberLoading(true);
        fetch(`/api/wallet/airtime-number?network=${network}`)
            .then((r) => r.json())
            .then((d) => {
                if (cancelled) return;
                if (d.number) setVtuNumber(d.number);
                else setNumberError(d.error || "Could not load the number. Please try again.");
            })
            .catch(() => !cancelled && setNumberError("Could not load the number. Please try again."))
            .finally(() => !cancelled && setNumberLoading(false));
        return () => { cancelled = true; };
    }, [network]);
    const numericAmount = Number(amount);
    const amountValid = Number.isInteger(numericAmount) && numericAmount >= MIN_AMOUNT;
    const valid = !!network && !!vtuNumber && amountValid && senderNumber.length === 11;

    const copyNumber = async () => {
        if (!vtuNumber) return;
        try {
            await navigator.clipboard.writeText(vtuNumber);
            dispatch(showToast({ type: "success", message: "Number copied" }));
        } catch {
            dispatch(showToast({ type: "error", message: "Could not copy. Please copy the number manually." }));
        }
    };

    const deposit = async () => {
        if (!valid || saving || !network) return;
        setSaving(true);
        try {
            const res = await fetch("/api/wallet/airtime-deposit", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ network, amount: numericAmount, sender_number: senderNumber }),
            });
            const data = await res.json();
            if (!res.ok) {
                dispatch(showToast({ type: "error", message: data.error || "Could not save your deposit." }));
                return;
            }
            setReceipt({ network: airtimeNetworkName(network), amount: numericAmount, sender: senderNumber });
            setReceivedOpen(true);
        } catch {
            dispatch(showToast({ type: "error", message: "Something went wrong. Please try again." }));
        } finally {
            setSaving(false);
        }
    };

    const reset = () => {
        setReceivedOpen(false);
        setNetwork(null);
        setAmount("");
        setSenderNumber("");
    };

    return (
        <PageLayout
            pageTitle="Fund with Airtime"
            className="px-4 bg-[#f5f5f5]"
            extraButton={
                <button onClick={() => setInfoOpen(true)} aria-label="How airtime funding works" className="p-1">
                    <InformationCircleIcon className="size-6" />
                </button>
            }
        >
            <div className="flex flex-col gap-5 pt-4 pb-24">
                <div className="rounded-2xl bg-yellow-100 border border-yellow-200 px-4 py-3 text-sm font-medium text-yellow-900">
                    No bank account needed. We convert your airtime to wallet balance.
                </div>

                <ol className="bg-white rounded-2xl border border-gray-100 p-5 flex flex-col gap-3">
                    {STEPS.map((step, i) => (
                        <li key={step} className="flex items-center gap-3 text-sm text-gray-900">
                            <span className="shrink-0 size-7 rounded-full bg-black text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
                            {step}
                        </li>
                    ))}
                </ol>

                <section>
                    <h3 className="text-base font-bold text-gray-900 mb-3">Telecom Network</h3>
                    <div className="grid grid-cols-3 gap-3">
                        {AIRTIME_NETWORKS.map((n) => {
                            const selected = network === n.id;
                            return (
                                <button
                                    key={n.id}
                                    onClick={() => setNetwork(n.id)}
                                    className={`bg-white rounded-2xl border-2 p-3 flex flex-col items-center gap-2 duration-100 ${
                                        selected ? "border-black" : "border-gray-100"
                                    }`}
                                >
                                    <span className={`size-3 rounded-full ${n.dot}`} />
                                    <span className="text-sm font-bold text-gray-900">{n.name}</span>
                                    <span className={`text-xs font-semibold rounded-full px-3 py-1 ${
                                        selected ? "bg-black text-white" : "bg-gray-100 text-gray-600"
                                    }`}>
                                        {selected ? "Selected" : "Select"}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </section>

                {network && (
                    <div className="bg-white rounded-2xl border border-gray-100 p-5">
                        <p className="text-sm font-semibold text-gray-700">Transfer airtime to this number</p>
                        {numberLoading ? (
                            <div className="mt-2 h-8 w-44 rounded-lg bg-gray-100 animate-pulse" />
                        ) : vtuNumber ? (
                            <div className="flex items-center justify-between gap-3 mt-2">
                                <span className="text-2xl font-extrabold tracking-wide text-gray-900">{vtuNumber}</span>
                                <Button text="Copy" size="xs" onClick={() => void copyNumber()} />
                            </div>
                        ) : (
                            <p className="text-sm text-red-500 mt-2">{numberError}</p>
                        )}
                        <p className="text-xs text-gray-500 mt-3">
                            You will need to leave the app to complete the transfer. Come back here after you send it.
                        </p>
                    </div>
                )}

                <section>
                    <h3 className="text-base font-bold text-gray-900 mb-3">Amount you want to transfer</h3>
                    <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500">₦</span>
                        <input
                            type="text"
                            inputMode="numeric"
                            value={amount}
                            onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
                            placeholder="1000"
                            className={`${inputClass} pl-9`}
                        />
                    </div>
                    <div className="flex flex-wrap gap-2 mt-3">
                        {CHIPS.map((chip) => (
                            <button
                                key={chip}
                                onClick={() => setAmount(String(chip))}
                                className={`rounded-full px-4 py-2 text-sm font-semibold border duration-100 ${
                                    numericAmount === chip ? "bg-black text-white border-black" : "bg-white text-gray-900 border-gray-200"
                                }`}
                            >
                                ₦{chip.toLocaleString()}
                            </button>
                        ))}
                    </div>
                    {amount !== "" && !amountValid && (
                        <span className="text-red-500 text-sm mt-2 block">Minimum is ₦{MIN_AMOUNT}</span>
                    )}
                </section>

                <section>
                    <h3 className="text-base font-bold text-gray-900 mb-3">Number you transferred airtime from</h3>
                    <input
                        type="text"
                        inputMode="numeric"
                        maxLength={11}
                        value={senderNumber}
                        onChange={(e) => setSenderNumber(e.target.value.replace(/\D/g, "").slice(0, 11))}
                        placeholder="e.g. 0803 123 4567"
                        className={inputClass}
                    />
                    <p className="text-xs text-gray-500 mt-2">
                        Enter the number you sent the airtime from. We use it to confirm your transfer.
                    </p>
                </section>
            </div>

            {/* Sticky Deposit button */}
            <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-white border-t border-gray-200 p-4">
                <button
                    disabled={!valid || saving}
                    onClick={() => void deposit()}
                    className={`w-full rounded-full py-3.5 text-sm font-bold text-white duration-100 ${
                        valid ? "bg-black active:bg-black/70" : "bg-gray-300"
                    }`}
                >
                    {saving ? "Saving deposit..." : "Deposit"}
                </button>
            </div>

            {/* Deposit received */}
            <DrawerModal isActive={receivedOpen} setIsActive={(v) => (v ? setReceivedOpen(true) : reset())} zIndexClass="z-30">
                <SheetHeader title="Deposit received" onClose={reset} />
                <p className="text-sm text-gray-500 mb-5">
                    We are converting your airtime to cash. Please check back in 5 minutes.
                </p>
                {receipt && (
                    <div className="flex flex-col gap-3 text-sm mb-8">
                        {[
                            ["Network", receipt.network],
                            ["Amount", naira(receipt.amount)],
                            ["Sender number", receipt.sender],
                        ].map(([label, value]) => (
                            <div key={label} className="flex justify-between gap-4">
                                <span className="text-gray-500">{label}</span>
                                <span className="font-semibold text-gray-900 text-right">{value}</span>
                            </div>
                        ))}
                    </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                    <Button text="Done" bordered classname="w-full" onClick={reset} />
                    <Button text="Check wallet" classname="w-full" onClick={() => router.push("/profile/wallet")} />
                </div>
            </DrawerModal>

            {/* How it works */}
            <DrawerModal isActive={infoOpen} setIsActive={setInfoOpen} zIndexClass="z-30">
                <SheetHeader title="How airtime funding works" onClose={() => setInfoOpen(false)} />
                {/* Dummy preview: it does not play */}
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-gradient-to-br from-yellow-400 via-yellow-600 to-black mb-5 select-none">
                    <div className="absolute left-4 top-4 text-white">
                        <p className="text-base font-bold">How to fund with Airtime</p>
                        <p className="text-xs text-white/80">Preview</p>
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div className="size-14 rounded-full bg-white/90 flex items-center justify-center">
                            <PlayIcon className="size-7 text-black ml-0.5" />
                        </div>
                    </div>
                    <span className="absolute right-3 bottom-3 rounded-md bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">0:45</span>
                </div>
                <p className="text-sm text-gray-600 mb-8">We convert your airtime to cash – check back in 5 minutes.</p>
                <Button text="Done" classname="w-full" onClick={() => setInfoOpen(false)} />
            </DrawerModal>
        </PageLayout>
    );
}

export default FundWithAirtime;
