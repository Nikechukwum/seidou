import { XMarkIcon } from "@heroicons/react/24/outline";

type Props = {
    title: string;
    onClose: () => void;
}

/** Title row with an X, for the top of a DrawerModal sheet. */
export const SheetHeader = ({ title, onClose }: Props) => {
    return (
        <div className="flex items-start justify-between gap-4 mb-4">
            <h2 className="text-xl font-bold text-[#111827]">{title}</h2>
            <button onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 p-2 text-gray-500 active:text-black">
                <XMarkIcon className="size-5" strokeWidth={2.5} />
            </button>
        </div>
    );
}
