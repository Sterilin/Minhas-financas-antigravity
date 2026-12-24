import { useEffect, useState } from 'react';
import {
  Car,
  Flame,
  GraduationCap,
  Heart,
  Home,
  Laptop,
  Plane,
  Shield,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { resolveGoalImageBlob } from '@/services/goals/goalImages';
import { useAuth } from '@/state/AuthContext';
import type { FinancialGoal } from '@/types/schemas';

export const GOAL_ICON_MAP: Record<string, LucideIcon> = {
  target: Target,
  shield: Shield,
  plane: Plane,
  home: Home,
  car: Car,
  laptop: Laptop,
  graduation: GraduationCap,
  heart: Heart,
  flame: Flame,
  wallet: Wallet,
};

interface GoalCoverImageProps {
  goal: Pick<FinancialGoal, 'title' | 'icon' | 'imageUrl' | 'imageDriveFileId'>;
  className?: string;
}

export function GoalCoverImage({ goal, className }: GoalCoverImageProps) {
  const { accessToken, isDevPreview } = useAuth();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [externalFailed, setExternalFailed] = useState(false);

  useEffect(() => {
    setExternalFailed(false);
  }, [goal.imageUrl]);

  useEffect(() => {
    if (!goal.imageDriveFileId) {
      setObjectUrl(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    void resolveGoalImageBlob(goal.imageDriveFileId, accessToken, isDevPreview).then((blob) => {
      if (cancelled || !blob) return;
      createdUrl = URL.createObjectURL(blob);
      setObjectUrl(createdUrl);
    });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [goal.imageDriveFileId, accessToken, isDevPreview]);

  const Icon = GOAL_ICON_MAP[goal.icon ?? 'target'] ?? Target;

  if (objectUrl) {
    return (
      <div className={`goal-cover ${className ?? ''}`}>
        <img src={objectUrl} alt={goal.title} className="goal-cover-img" />
      </div>
    );
  }

  if (goal.imageUrl && !externalFailed && /^https?:\/\//i.test(goal.imageUrl)) {
    return (
      <div className={`goal-cover ${className ?? ''}`}>
        <img
          src={goal.imageUrl}
          alt={goal.title}
          className="goal-cover-img"
          onError={() => setExternalFailed(true)}
        />
      </div>
    );
  }

  return (
    <div className={`goal-cover goal-cover-icon ${className ?? ''}`} aria-hidden="true">
      <Icon size={34} strokeWidth={1.65} />
    </div>
  );
}
