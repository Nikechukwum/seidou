'use client'
import { Button } from "@/components/Button";
import { ListCard } from "@/components/ListCard";
import { Modal } from "@/components/Modal";
import { PageLayout } from "@/components/PageLayout";
import { InformationCircleIcon } from "@heroicons/react/24/solid";
import { WrenchScrewdriverIcon } from "@heroicons/react/24/solid";
import { Fragment, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "@/redux/store";
import useAuth from "@/hooks/useAuth";
import useClaimLoyaltyReward from "@/hooks/useClaimLoyaltyReward";
import useAdFrequency from "@/hooks/useAdFrequency";
import { AdsterraNativeBanner } from "@/components/AdsterraNativeBanner";
import { ADSTERRA_NATIVE_SCRIPTS, ADSTERRA_SMARTLINK_URL, openSmartlink, shuffledAdSlots } from "@/lib/adsterra";

const LoyaltyRewardsPage = () => {
    const [featureModal, setFeatureModal] = useState(false)
    const { checkSession } = useAuth()
    const { claim, claimingId } = useClaimLoyaltyReward()
    const { user } = useSelector((state: RootState) => state.auth)

    const rewards = user?.loyalty_rewards ?? []

    // Native ads shuffled in between the reward cards (none when there are
    // no cards): 1 ad for under 4
    // cards, 2 for under 10, then 1 per 5 cards (as many as there are
    // Native Banner codes). Picked after load, not during the server render,
    // so the random spots don't cause a hydration mismatch.
    const [adSlots, setAdSlots] = useState<number[]>([])
    useEffect(() => {
        setAdSlots(shuffledAdSlots(rewards.length))
    }, [rewards.length])

    // Adsterra Smartlink on Claim taps 4, 8, 12, ... (not every tap). It is
    // opened BEFORE the claim starts: a new tab is only allowed directly in
    // the tap, not after an await. The claim itself always goes through.
    const { shouldShowAd } = useAdFrequency("reward-hub-claim-v2", 4)
    type Reward = (typeof rewards)[number]
    const handleClaim = (reward: Reward) => {
        if (ADSTERRA_SMARTLINK_URL && shouldShowAd()) openSmartlink()
        claim(reward)
    }

    useEffect(() => {
        checkSession(false)
    }, [])

    return (
        <PageLayout pageTitle="Reward Hub" className="px-4 bg-white">

            <Modal isActive={featureModal} setIsActive={setFeatureModal}>
                <div className="flex flex-col items-center text-center">
                    <div className="w-18 h-18 bg-gray-100 rounded-full flex items-center justify-center mb-6">
                        <WrenchScrewdriverIcon className="w-8 h-8 text-black" />
                    </div>

                    <h2 className="text-xl font-bold text-gray-900 mb-2">
                        Under Construction
                    </h2>
                    <p className="text-slate-500 mb-8 text-sm">
                        We are working hard to bring this feature to life. It will be available in a future update.
                    </p>

                    <Button text="Got it" classname="w-full py-3.5" onClick={()=>{setFeatureModal(false)}}/>
                </div>
            </Modal>

            {rewards.length === 0 ? (
                <>
                    <div className="flex flex-col items-center justify-center text-center py-24 text-slate-500">
                        <p className="font-medium">No rewards yet</p>
                        <p className="text-sm mt-1">Any unclaimed rewards will appear here.</p>
                    </div>
                    {/* no native ad when there are no reward cards */}
                </>
            ) : (
                <div className="flex flex-col gap-4.5">
                    {rewards.map((reward, index) => (
                        <Fragment key={reward.id}>
                        <ListCard
                            id={index + 1}
                        >
                            <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-lg text-gray-900">
                                    B {reward.amount}
                                </span>
                                <InformationCircleIcon className="size-5.5 text-gray-500"/>
                            </div>
                            <div className="flex justify-between">
                                {/* Both buttons share one fixed width (w-28) so Claim
                                    matches Learn More exactly. Claim gets a transparent
                                    border so its height matches the bordered Learn More. */}
                                <Button
                                    text="Learn More"
                                    classname="text-xs w-28"
                                    size="xs"
                                    bordered={true}
                                    onClick={() => setFeatureModal(true)}
                                />
                                <button
                                    className="w-28 border border-transparent bg-[#60A5FA] hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold py-2 px-4 rounded-full transition-colors"
                                    onClick={() => handleClaim(reward)}
                                    disabled={claimingId !== null}
                                >
                                    {claimingId === reward.id ? "Claiming..." : "Claim"}
                                </button>
                            </div>
                        </ListCard>
                        {/* each ad slot uses its own native code (Adsterra
                            allows each code once per page) */}
                        {adSlots.includes(index) && (
                            <AdsterraNativeBanner src={ADSTERRA_NATIVE_SCRIPTS[adSlots.indexOf(index)]} />
                        )}
                        </Fragment>
                    ))}
                </div>
            )}
        </PageLayout>
     );
}

export default LoyaltyRewardsPage;
