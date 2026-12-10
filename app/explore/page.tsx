'use client'
import ExploreSearchBar from "@/components/ExploreSearchBar";
import { sanityClient } from "@/lib/sanity/client";
import Image from "next/image";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { ProductInfo } from "@/components/ProductInfo";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { WrenchScrewdriverIcon } from "@heroicons/react/24/solid";

// Local card art (and label changes) for the root categories, keyed by Sanity slug.
// `underConstruction` cards open the Under Construction notice instead of navigating.
const CATEGORY_OVERRIDES: Record<string, { image: string; title?: string; underConstruction?: boolean }> = {
    'health-and-beauty': { image: '/land-wars/categories/health-and-beauty.jpeg', underConstruction: true },
    'fashion-men': { image: '/land-wars/categories/mens-fashion.jpeg' },
    'food': { image: '/land-wars/categories/electronics.jpeg', title: 'Electronics', underConstruction: true },
    'fashion-women': { image: '/land-wars/categories/womwn-fashion.jpeg' },
};

const ExplorePage = () => {

    const [rootCategories, setRootCategories] = useState<{
        _id: string,
        title: string,
        slug: string,
        imageUrl: string
    }[]>([])
    const [underConstruction, setUnderConstruction] = useState(false)

    useEffect(() => {
        const getRootCategories = async () => {
        const results = await sanityClient.fetch(`*[_type == 'category' && isRootCategory == true]{
            _id,
            title,
            "slug": slug.current,
            "imageUrl": images[0].asset->url
        }`);
            setRootCategories(results);
        }
        getRootCategories();
    }, []);

    return (
    <div className="pt-5 pb-20">

        <ExploreSearchBar />
        <div className="relative z-60">
            <Suspense>
                <ProductInfo />
            </Suspense>
        </div>

        <div className="grid grid-cols-2 gap-4 px-4">
            {rootCategories.map((category)=>{
                const override = CATEGORY_OVERRIDES[category.slug]
                const cardClass = "w-full aspect-[1/1.6] overflow-hidden flex flex-col text-left"
                const content = (
                    <>
                        <div className="relative grow overflow-hidden rounded-2xl">
                            <Image
                                placeholder="blur"
                                blurDataURL="/placeholder.png"
                                className="object-cover"
                                fill
                                src={override?.image || category.imageUrl || '/placeholder.png'}
                                alt="Product Image"
                                sizes="(max-width: 768px) 200px, 500px"
                            />
                        </div>
                        <div className="shrink-0 p-2 text-sm font-medium">
                            {override?.title || category.title}
                        </div>
                    </>
                )
                if (override?.underConstruction) {
                    return (
                        <button key={category._id} onClick={()=>{setUnderConstruction(true)}} className={cardClass}>
                            {content}
                        </button>
                    )
                }
                return(
                    <Link 
                        key={category._id} 
                        href={`/explore/${category.slug}`}
                        className={cardClass}
                    >
                        {content}
                    </Link>
                )
            })}
        </div>

        <Modal isActive={underConstruction} setIsActive={setUnderConstruction}>
            <div className="flex flex-col items-center text-center">
                <div className="w-18 h-18 bg-gray-100 rounded-full flex items-center justify-center mb-6">
                    <WrenchScrewdriverIcon className="w-8 h-8 text-black" />
                </div>
                <h2 className="text-xl font-bold text-gray-900 mb-2">Under Construction</h2>
                <p className="text-slate-500 mb-8 text-sm">We are working hard to bring this feature to life. It will be available in a future update.</p>
                <Button text="Got it" classname="w-full py-3.5" onClick={()=>{setUnderConstruction(false)}}/>
            </div>
        </Modal>
    </div>
    );
}

export default ExplorePage;