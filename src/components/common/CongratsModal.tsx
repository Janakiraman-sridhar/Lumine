import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { BookOpen } from 'lucide-react';
import styles from './CongratsModal.module.css';

const EMOJIS = ['🎉', '⭐', '📚', '✨', '🌟', '🎊', '💫', '🏆'];
const NUM_EMOJIS = 12;

interface CongratsModalProps {
  book: { id: string; title: string; author: string };
  onClose: () => void;
}

export default function CongratsModal({ book, onClose }: CongratsModalProps) {
  const navigate = useNavigate();
  const [pieces, setPieces] = useState<{ id: number; dx: number; dy: number; emoji: string; x: number; y: number }[]>([]);

  useEffect(() => {
    const centerX = 50;
    const centerY = 40;
    const newPieces = Array.from({ length: NUM_EMOJIS }, (_, i) => {
      const angle = (i / NUM_EMOJIS) * 2 * Math.PI + Math.random() * 0.5;
      const dist = 80 + Math.random() * 60;
      const dx = Math.cos(angle) * dist - 50;
      const dy = Math.sin(angle) * dist - 50;
      return {
        id: i,
        dx,
        dy,
        emoji: EMOJIS[i % EMOJIS.length],
        x: centerX + (Math.random() - 0.5) * 20,
        y: centerY + (Math.random() - 0.5) * 20,
      };
    });
    setPieces(newPieces);
  }, []);

  const handlePostReview = () => {
    onClose();
    // Navigate to book detail page instead
    navigate(`/book/${book.id}`);
  };

  return (
    <motion.div
      className={styles.overlay}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className={styles.modal}
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ type: 'spring', damping: 25, stiffness: 400 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.confetti}>
          {pieces.map((p) => (
            <motion.span
              key={p.id}
              className={styles.emojiBurst}
              style={{
                left: `${p.x}%`,
                top: `${p.y}%`,
              }}
              initial={{ scale: 0, x: 0, y: 0, opacity: 0 }}
              animate={{
                scale: 1,
                x: p.dx,
                y: p.dy,
                opacity: [0, 0.9, 0],
              }}
              transition={{
                duration: 1.2,
                delay: p.id * 0.04,
                opacity: { times: [0, 0.2, 1], duration: 1.2 },
              }}
            >
              {p.emoji}
            </motion.span>
          ))}
        </div>

        <motion.div
          className={styles.iconWrap}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', damping: 12, delay: 0.1 }}
        >
          <BookOpen size={40} strokeWidth={2} />
        </motion.div>

        <motion.h2
          className={styles.title}
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.2 }}
        >
          Congratulations!
        </motion.h2>
        <motion.p
          className={styles.subtitle}
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.3 }}
        >
          You&apos;ve completed <span className={styles.bookTitle}>{book.title}</span>!
        </motion.p>

        <motion.div
          className={styles.actions}
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.4 }}
        >
          <button type="button" className={styles.primaryBtn} onClick={handlePostReview}>
            View book
          </button>
          <button type="button" className={styles.secondaryBtn} onClick={onClose}>
            Maybe later
          </button>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
