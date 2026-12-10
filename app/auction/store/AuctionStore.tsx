'use client'
import { PageLayout } from "@/components/PageLayout";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { WrenchScrewdriverIcon } from "@heroicons/react/24/solid";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "@/redux/store";
import { PartialUpdateUser } from "@/redux/authSlice";
import { showToast } from "@/redux/toastSlice";
import useAuth from "@/hooks/useAuth";

// Each pack is paid for in Naira from the main wallet and credits Bidding Currency (BC)
const BIDPACKS = [
    { name: 'Bidpack — Starter', credits: 100000, short: '100K', naira: 10 },
    { name: 'Bidpack — Pro', credits: 1000000, short: '1M', naira: 100 },
    { name: 'Bidpack — Mega', credits: 10000000, short: '10M', naira: 1000 },
];
type Bidpack = typeof BIDPACKS[number];

const AuctionStore = () => {
    const dispatch = useDispatch();
    const { checkSession } = useAuth();
    const { user } = useSelector((state: RootState) => state.auth);
    // Name of the pack being bought, so only that card shows "Processing..."
    const [purchasing, setPurchasing] = useState<string | null>(null);
    const [underConstruction, setUnderConstruction] = useState(false);

    useEffect(() => {
        checkSession(false);
    }, []);

    const handleBuy = async (pack: Bidpack) => {
        if (!user?.id) {
            dispatch(showToast({ type: "error", message: "Please sign in to buy a bidpack." }));
            return;
        }
        if (purchasing) return;

        // Check the wallet before calling the server (the server checks again)
        if (Number(user.cash_balance ?? 0) < pack.naira) {
            dispatch(showToast({ type: "error", message: "Insufficient funds." }));
            return;
        }

        setPurchasing(pack.name);
        try {
            const res = await fetch('/api/landwars/purchase-bidpack', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ naira_amount: pack.naira, credit_amount: pack.credits }),
            });

            const data = await res.json();

            if (!res.ok) {
                dispatch(showToast({ type: "error", message: data.error || "Could not complete the purchase." }));
                return;
            }

            dispatch(PartialUpdateUser({
                cash_balance: Number(data.wallet_balance),
                bidding_balance: Number(data.landwars_balance),
            }));
            dispatch(showToast({ type: "success", message: "Your purchase is successful" }));
        } catch {
            dispatch(showToast({ type: "error", message: "Something went wrong. Please try again." }));
        } finally {
            setPurchasing(null);
        }
    };

    return (
        <PageLayout pageTitle="Store" className="px-4 bg-[#f5f5f5]">
            <div className="flex flex-col gap-4 pt-4">
                {BIDPACKS.map((pack) => (
                    <div key={pack.name} className="bg-white rounded-3xl border border-gray-100 shadow-sm p-4 flex flex-col gap-4">
                        <div className="flex items-center gap-4">
                            <div className="relative shrink-0 size-16 rounded-2xl overflow-hidden">
                                <Image src="/land-wars/store/bc-coin.jpeg" alt="BC coin" fill sizes="64px" className="object-cover" />
                            </div>
                            <div className="flex flex-col min-w-0">
                                <span className="text-base font-bold text-gray-900">{pack.name}</span>
                                <span className="text-sm font-semibold text-gray-900">{pack.short} BC</span>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <Button
                                size="sm"
                                bordered
                                classname="border-2! border-black!"
                                text={purchasing === pack.name ? "Processing..." : `Pay ₦${pack.naira.toLocaleString()}`}
                                onClick={() => handleBuy(pack)}
                            />
                            <Button
                                size="sm"
                                text="Price Chop"
                                classname="bg-green-600! active:bg-green-700!"
                                onClick={() => setUnderConstruction(true)}
                            />
                        </div>
                    </div>
                ))}
            </div>

            <Modal isActive={underConstruction} setIsActive={setUnderConstruction}>
                <div className="flex flex-col items-center text-center">
                    <div className="w-18 h-18 bg-gray-100 rounded-full flex items-center justify-center mb-6">
                        <WrenchScrewdriverIcon className="w-8 h-8 text-black" />
                    </div>
                    <h2 className="text-xl font-bold text-gray-900 mb-2">Under Construction</h2>
                    <p className="text-slate-500 mb-8 text-sm">We are working hard to bring this feature to life. It will be available in a future update.</p>
                    <Button text="Got it" classname="w-full py-3.5" onClick={() => { setUnderConstruction(false) }} />
                </div>
            </Modal>
        </PageLayout>
    );
}

export default AuctionStore;
