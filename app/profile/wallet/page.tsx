'use client'
import { Button } from "@/components/Button";
import { PageLayout } from "@/components/PageLayout";
import { DrawerModal } from "@/components/DrawerModal";
import { SheetHeader } from "@/components/SheetHeader";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { airtimeNetworkName } from "@/lib/vtuNumbers";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "@/redux/store";
import { PartialUpdateUser } from "@/redux/authSlice";
import { showToast } from "@/redux/toastSlice";
import { initializePaystack, generateDepositReference } from "@/lib/paystack";
import { saveAndLinkEmail } from "@/lib/linkEmail";

const MIN_DEPOSIT = 1000;

type AirtimeDeposit = {
  id: string;
  network: string;
  amount: number;
  sender_number: string;
  status: string;
};

const DEPOSIT_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-yellow-100 text-yellow-800" },
  credited: { label: "Credited", className: "bg-green-100 text-green-700" },
  failed: { label: "Failed", className: "bg-red-100 text-red-700" },
};

const nairaAmount = (n: number) =>
  `₦${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const Wallet = () => {
  const dispatch = useDispatch();
  const router = useRouter();
  const { user } = useSelector((state: RootState) => state.auth);

  // "How do you want to fund your wallet?" sheet
  const [fundChoiceActive, setFundChoiceActive] = useState(false);
  const [deposits, setDeposits] = useState<AirtimeDeposit[] | null>(null);

  const [depositModalActive, setDepositModalActive] = useState(false);
  const [amount, setAmount] = useState<string>("");
  const [amountError, setAmountError] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  // Accounts made with a phone number have no email yet, and Paystack needs
  // one. It is asked for here, saved to the profile, and the top-up continues.
  const [emailModalActive, setEmailModalActive] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [emailError, setEmailError] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  const balance = user?.cash_balance ?? 0;
  const numericAmount = Number(amount);

  useEffect(() => {
    if (!user?.id) return;
    fetch("/api/wallet/airtime-deposit")
      .then((r) => r.json())
      .then((d) => setDeposits(d.deposits ?? []))
      .catch(() => setDeposits([]));
  }, [user?.id]);
  const hasPending = (deposits ?? []).some((d) => d.status === "pending");


  const showError = (message: string) =>
    dispatch(showToast({ type: "error", message }));

  const verifyDeposit = async (reference: string) => {
    try {
      const res = await fetch("/api/wallet/deposit/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference }),
      });
      const data = await res.json();

      if (!res.ok) {
        showError(data?.error || "Could not verify your payment. Please contact support.");
        return;
      }

      // Update the balance in place without a page reload
      dispatch(PartialUpdateUser({ cash_balance: data.newBalance }));
      dispatch(showToast({ type: "success", message: "Deposit Successful" }));
      setAmount("");
      setAmountError("");
      setDepositModalActive(false);
    } catch {
      showError("Could not verify your payment. Please contact support.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTopUp = async (emailOverride?: string) => {
    if (!user?.id) {
      showError("You must be signed in to deposit.");
      return;
    }

    if (!amount || !Number.isFinite(numericAmount) || numericAmount < MIN_DEPOSIT) {
      setAmountError(`Minimum deposit is ₦${MIN_DEPOSIT}.`);
      return;
    }

    const email = emailOverride ?? user.email;
    if (!email) {
      setEmailError("");
      setDepositModalActive(false);
      setEmailModalActive(true);
      return;
    }

    if (!process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY) {
      showError("Paystack is not configured. Please contact support.");
      return;
    }

    setAmountError("");
    setIsProcessing(true);

    const reference = generateDepositReference(user.id);

    try {
      await initializePaystack(
        {
          key: process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY,
          email,
          amount: Math.round(numericAmount * 100), // Paystack uses kobo
          currency: "NGN",
          reference,
          metadata: { userId: user.id, type: "wallet_deposit" },
        },
        {
          onSuccess: () => verifyDeposit(reference),
          onCancel: () => {
            setIsProcessing(false);
            showError("Payment cancelled.");
          },
        }
      );
    } catch (err) {
      console.error("[wallet] paystack init failed:", err);
      setIsProcessing(false);
      showError("Could not open the payment window. Please try again.");
    }
  };

  const saveEmailAndTopUp = async () => {
    if (!user?.id) return;
    setSavingEmail(true);
    const result = await saveAndLinkEmail(user.id, emailInput, "/profile/wallet");
    setSavingEmail(false);
    if (!result.ok) {
      setEmailError(result.error);
      return;
    }
    dispatch(PartialUpdateUser({ email: result.email }));
    setEmailModalActive(false);
    if (result.confirmationSent) {
      dispatch(showToast({
        type: "success",
        message: `We've sent a link to ${result.email}. Confirm it so you can reset your password if you ever forget it.`,
      }));
    }
    void handleTopUp(result.email);
  };

  return (
    <PageLayout pageTitle="Wallet" className="px-4">
      <div className="flex flex-col items-center justify-center">
        {/* Balance Section */}
        <div className="flex flex-col items-center px-5 py-12">
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-extrabold text-[#111827]">
              ₦{balance.toLocaleString()}
            </span>
          </div>
          <p className="text-slate-500 font-medium text-sm mt-1">Available</p>
        </div>

        {/* Action Buttons */}
        <div className="flex justify-between w-full gap-4">
          <Button text="Deposit" classname="w-full text-base!" onClick={() => setFundChoiceActive(true)} />
          <Button text="Withdraw" bordered classname="w-full text-base!" onClick={() => router.push("/profile/wallet/withdraw")} />
        </div>
      </div>

      {/* Recent activity (airtime deposits) */}
      <section className="mt-10">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-[#111827]">Recent activity</h3>
          {hasPending && <span className="text-xs font-semibold text-yellow-800">Pending credit in 5 min</span>}
        </div>
        {deposits && deposits.length > 0 ? (
          <div className="flex flex-col gap-3">
            {deposits.map((d) => {
              const status = DEPOSIT_STATUS[d.status] ?? DEPOSIT_STATUS.pending;
              return (
                <div key={d.id} className="flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">{airtimeNetworkName(d.network)} airtime deposit</p>
                    <p className="text-xs text-gray-500">From {d.sender_number}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-sm font-bold text-gray-900">{nairaAmount(d.amount)}</span>
                    <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${status.className}`}>{status.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : deposits ? (
          <div className="rounded-2xl border border-dashed border-gray-200 p-6 text-center">
            <p className="text-sm font-semibold text-gray-900">No deposits yet</p>
            <p className="text-xs text-gray-500 mt-1">Fund with airtime to see your pending deposit here.</p>
          </div>
        ) : null}
      </section>

      {/* How do you want to fund your wallet? */}
      <DrawerModal isActive={fundChoiceActive} setIsActive={setFundChoiceActive}>
        <SheetHeader title="How do you want to fund your wallet?" onClose={() => setFundChoiceActive(false)} />
        <p className="text-gray-500 -mt-2 mb-5">Choose the option that works for you.</p>
        <div className="flex flex-col gap-3">
          {[
            {
              title: "Fund with Airtime",
              text: "No bank account needed. Convert your MTN, Glo or Airtel airtime to wallet balance.",
              onClick: () => {
                setFundChoiceActive(false);
                router.push("/profile/wallet/fund-airtime");
              },
            },
            {
              title: "Fund without Airtime",
              text: "Use USSD, card or bank transfer.",
              onClick: () => {
                setFundChoiceActive(false);
                setDepositModalActive(true);
              },
            },
          ].map((option) => (
            <button
              key={option.title}
              onClick={option.onClick}
              className="flex items-center gap-3 rounded-2xl border border-gray-200 p-4 text-left active:bg-gray-50"
            >
              <div className="min-w-0 grow">
                <p className="text-base font-bold text-[#111827]">{option.title}</p>
                <p className="text-sm text-gray-500 mt-0.5">{option.text}</p>
              </div>
              <ChevronRightIcon className="size-5 shrink-0 text-gray-400" />
            </button>
          ))}
        </div>
      </DrawerModal>

      {/* Deposit Modal */}
      <DrawerModal isActive={depositModalActive} setIsActive={setDepositModalActive}>
        <SheetHeader title="Deposit Amount" onClose={() => setDepositModalActive(false)} />
        <p className="text-gray-500 mb-3">Enter the amount you want to deposit into your wallet.</p>
        <div className="space-y-10">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">
              Amount (₦)
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={MIN_DEPOSIT}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (amountError) setAmountError("");
              }}
              placeholder="Enter amount"
              className="w-full px-4 py-3 border border-gray-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#111827]"
            />
            {amountError ? (
              <span className="text-red-500 text-sm mt-1 block">{amountError}</span>
            ) : (
              <span className="text-gray-400 text-sm mt-1 block">
                Min. deposit: ₦{MIN_DEPOSIT}
              </span>
            )}
          </div>
          <Button
            text={isProcessing ? "Processing..." : "Top Up"}
            classname="w-full py-3"
            onClick={isProcessing ? undefined : () => void handleTopUp()}
          />
        </div>
      </DrawerModal>

      {/* Email needed for payment (accounts made with a phone number) */}
      <DrawerModal isActive={emailModalActive} setIsActive={setEmailModalActive}>
        <h2 className="text-xl font-bold text-[#111827] mb-4">Add your email</h2>
        <p className="text-gray-500 mb-3">
          Our payment partner, Paystack, needs an email address to send your receipt. We&apos;ll save it to your account.
        </p>
        <div className="space-y-10">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Email</label>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={emailInput}
              onChange={(e) => {
                setEmailInput(e.target.value);
                if (emailError) setEmailError("");
              }}
              placeholder="john@africa.com"
              className="w-full px-4 py-3 border border-gray-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#111827]"
            />
            {emailError && <span className="text-red-500 text-sm mt-1 block">{emailError}</span>}
          </div>
          <Button
            text={savingEmail ? "Saving..." : "Save and Top Up"}
            classname="w-full py-3"
            onClick={savingEmail ? undefined : () => void saveEmailAndTopUp()}
          />
        </div>
      </DrawerModal>

    </PageLayout>
  );
};

export default Wallet;
