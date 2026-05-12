import { memo } from 'react';
import { motion } from 'framer-motion';
import { Target, ChevronRight } from 'lucide-react';
import styles from './ReadingGoalProgress.module.css';

interface ReadingGoalProgressProps {
  completed: number;
  goal: number;
  percentage: number;
  period?: 'day' | 'week' | 'month' | 'year';
  periodLabel?: string;
  onEdit?: () => void;
  onViewAll?: () => void;
}

function ReadingGoalProgress({ completed, goal, percentage, period = 'day', periodLabel = 'Today', onEdit, onViewAll }: ReadingGoalProgressProps) {
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  return (
    <div className={styles.container}>
      {onViewAll && (
        <button className={styles.viewAllBtn} onClick={onViewAll} title="View reading statistics">
          <span>View All</span>
          <ChevronRight size={14} />
        </button>
      )}
      <div className={styles.progressRing}>
        <svg className={styles.svg} width="150" height="150" viewBox="0 0 150 150">
          {/* Background circle */}
          <circle
            className={styles.circleBg}
            cx="75"
            cy="75"
            r={radius}
            fill="none"
            strokeWidth="8"
          />
          {/* Progress circle */}
          <motion.circle
            className={styles.circleProgress}
            cx="75"
            cy="75"
            r={radius}
            fill="none"
            strokeWidth="8"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 1, ease: 'easeOut' }}
            transform="rotate(-90 75 75)"
          />
        </svg>
        <div className={styles.centerContent}>
          <div className={styles.minutesRead}>{completed}</div>
          <div className={styles.label}>minutes</div>
        </div>
      </div>
      <div className={styles.rightContent}>
        <div className={styles.periodLabel}>{periodLabel}</div>
      </div>
      {onEdit && (
        <button className={styles.editBtn} onClick={onEdit} title="Edit reading goal">
          <Target size={16} />
          <span>Edit Goal</span>
        </button>
      )}
    </div>
  );
}

export default memo(ReadingGoalProgress);
