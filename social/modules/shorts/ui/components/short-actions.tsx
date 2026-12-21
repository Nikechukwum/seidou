"use client";

import { HeartIcon, MessageCircleIcon, Share2Icon } from "lucide-react";

import { cn } from "@/social/lib/utils";
import { toast } from "@/social/lib/toast";
import { trpc } from "@/social/trpc/client";
import { useViewer } from "@/social/hooks/use-viewer";
import { shareVideo } from "@/social/modules/videos/share-video";

interface ShortActionsProps {
  videoId: string;
  likeCount: number;
  /** On screen: the viewer's own like is only looked up then. */
  isActive: boolean;
  onComment: () => void;
}

export const ShortActions = ({ videoId, likeCount, isActive, onComment }: ShortActionsProps) => {
  const utils = trpc.useUtils();
  const { isLoaded, isSignedIn, requireSignIn } = useViewer();
  const { data: video } = trpc.videos.getOne.useQuery(
    { id: videoId },
    { enabled: isActive && isLoaded && isSignedIn }
  );

  const like = trpc.videoReactions.like.useMutation({
    // Shown at once, and put back if the server refuses
    onMutate: async () => {
      await utils.videos.getOne.cancel({ id: videoId });
      const previous = utils.videos.getOne.getData({ id: videoId });
      if (previous) {
        const wasLiked = previous.viewerReaction === "like";
        utils.videos.getOne.setData(
          { id: videoId },
          {
            ...previous,
            viewerReaction: wasLiked ? null : "like",
            likeCount: previous.likeCount + (wasLiked ? -1 : 1),
          }
        );
      }
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) utils.videos.getOne.setData({ id: videoId }, context.previous);
      if (error.data?.code === "UNAUTHORIZED") return requireSignIn();
      toast.error("Something went wrong");
    },
    onSettled: () => utils.videos.getOne.invalidate({ id: videoId }),
  });

  const isLiked = video?.viewerReaction === "like";
  const likes = video?.likeCount ?? likeCount;

  const handleLike = () => {
    if (!isSignedIn) return requireSignIn();
    // A tap toggles, so wait until it is known whether they already like it
    if (video && !like.isPending) like.mutate({ videoId });
  };

  return (
    <div className="absolute bottom-20 right-3 flex flex-col items-center gap-5 text-white">
      <ActionButton
        label={isLiked ? "Unlike" : "Like"}
        text={likes > 0 ? formatCount(likes) : "Like"}
        onClick={handleLike}
      >
        <HeartIcon className={cn("size-7", isLiked && "fill-red-500 text-red-500")} />
      </ActionButton>
      <ActionButton label="Comment" onClick={onComment}>
        <MessageCircleIcon className="size-7" />
      </ActionButton>
      <ActionButton label="Share" onClick={() => void shareVideo(videoId)}>
        <Share2Icon className="size-7" />
      </ActionButton>
    </div>
  );
};

const formatCount = (count: number) =>
  Intl.NumberFormat("en", { notation: "compact" }).format(count);

const ActionButton = ({
  label,
  text = label,
  onClick,
  children,
}: {
  label: string;
  text?: string;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    className="flex flex-col items-center gap-1 transition-transform active:scale-90"
  >
    {children}
    <span className="text-[10px] font-medium">{text}</span>
  </button>
);
