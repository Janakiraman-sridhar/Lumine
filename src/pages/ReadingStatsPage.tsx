import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronLeft, Calendar, TrendingUp, Clock } from 'lucide-react';
import { useReadingSessions } from '../hooks/useBooks';
import styles from './ReadingStatsPage.module.css';

type FilterPeriod = 'day' | 'month' | 'year';

export default function ReadingStatsPage() {
  const navigate = useNavigate();
  const readingSessions = useReadingSessions();
  const [filterPeriod, setFilterPeriod] = useState<FilterPeriod>('day');

  // Calculate reading streaks and statistics
  const stats = useMemo(() => {
    const now = new Date();
    const sessions = readingSessions.filter(s => s.endTime && s.startTime);

    // Group sessions by date
    const sessionsByDate = new Map<string, number>(); // date string -> minutes

    sessions.forEach(session => {
      if (!session.endTime || !session.startTime) return;
      
      const startDate = new Date(session.startTime);
      const endDate = new Date(session.endTime);
      
      // Calculate minutes for this session
      const minutes = Math.floor((session.endTime - session.startTime) / (1000 * 60));
      
      // Add minutes to each day the session spans
      const currentDate = new Date(startDate);
      while (currentDate <= endDate) {
        const dateKey = currentDate.toISOString().split('T')[0];
        const dayStart = new Date(currentDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(currentDate);
        dayEnd.setHours(23, 59, 59, 999);
        
        const sessionStart = new Date(Math.max(session.startTime, dayStart.getTime()));
        const sessionEnd = new Date(Math.min(session.endTime, dayEnd.getTime()));
        
        if (sessionEnd > sessionStart) {
          const dayMinutes = Math.floor((sessionEnd.getTime() - sessionStart.getTime()) / (1000 * 60));
          sessionsByDate.set(dateKey, (sessionsByDate.get(dateKey) || 0) + dayMinutes);
        }
        
        currentDate.setDate(currentDate.getDate() + 1);
        currentDate.setHours(0, 0, 0, 0);
      }
    });

    // Calculate streaks
    const dates = Array.from(sessionsByDate.keys()).sort().reverse();
    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 0;
    
    if (dates.length > 0) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayKey = today.toISOString().split('T')[0];
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayKey = yesterday.toISOString().split('T')[0];
      
      // Check current streak (consecutive days from today backwards)
      let checkDate = new Date(today);
      while (dates.includes(checkDate.toISOString().split('T')[0])) {
        currentStreak++;
        checkDate.setDate(checkDate.getDate() - 1);
      }
      
      // Calculate longest streak
      for (let i = 0; i < dates.length; i++) {
        if (i === 0) {
          tempStreak = 1;
        } else {
          const prevDate = new Date(dates[i - 1]);
          const currDate = new Date(dates[i]);
          const diffDays = Math.floor((prevDate.getTime() - currDate.getTime()) / (1000 * 60 * 60 * 24));
          
          if (diffDays === 1) {
            tempStreak++;
          } else {
            longestStreak = Math.max(longestStreak, tempStreak);
            tempStreak = 1;
          }
        }
      }
      longestStreak = Math.max(longestStreak, tempStreak);
    }

    // Filter by period and calculate total
    let filteredDates: string[] = [];
    let totalMinutes = 0;
    
    const filterDate = new Date();
    filterDate.setHours(0, 0, 0, 0);
    
    switch (filterPeriod) {
      case 'day':
        const todayKey = filterDate.toISOString().split('T')[0];
        if (sessionsByDate.has(todayKey)) {
          filteredDates = [todayKey];
          totalMinutes = sessionsByDate.get(todayKey) || 0;
        }
        break;
      case 'month':
        const monthStart = new Date(filterDate.getFullYear(), filterDate.getMonth(), 1);
        dates.forEach(dateKey => {
          const date = new Date(dateKey);
          if (date >= monthStart && date <= filterDate) {
            filteredDates.push(dateKey);
            totalMinutes += sessionsByDate.get(dateKey) || 0;
          }
        });
        break;
      case 'year':
        const yearStart = new Date(filterDate.getFullYear(), 0, 1);
        dates.forEach(dateKey => {
          const date = new Date(dateKey);
          if (date >= yearStart && date <= filterDate) {
            filteredDates.push(dateKey);
            totalMinutes += sessionsByDate.get(dateKey) || 0;
          }
        });
        break;
    }

    return {
      currentStreak,
      longestStreak,
      totalMinutes,
      totalHours: Math.floor(totalMinutes / 60),
      totalDays: filteredDates.length,
      sessionsByDate,
      filteredDates: filteredDates.sort().reverse(),
    };
  }, [readingSessions, filterPeriod]);

  const formatPeriodLabel = () => {
    const now = new Date();
    switch (filterPeriod) {
      case 'day':
        return now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      case 'month':
        return now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      case 'year':
        return now.getFullYear().toString();
      default:
        return '';
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={() => navigate(-1)}>
          <ChevronLeft size={24} />
        </button>
        <h1 className={styles.title}>Reading Statistics</h1>
      </header>

      <div className={styles.content}>
        {/* Streaks Section */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Reading Streaks</h2>
          <div className={styles.streakGrid}>
            <div className={styles.streakCard}>
              <div className={styles.streakIcon}>
                <TrendingUp size={24} />
              </div>
              <div className={styles.streakValue}>{stats.currentStreak}</div>
              <div className={styles.streakLabel}>Current Streak</div>
              <div className={styles.streakSubtext}>days</div>
            </div>
            <div className={styles.streakCard}>
              <div className={styles.streakIcon}>
                <Calendar size={24} />
              </div>
              <div className={styles.streakValue}>{stats.longestStreak}</div>
              <div className={styles.streakLabel}>Longest Streak</div>
              <div className={styles.streakSubtext}>days</div>
            </div>
          </div>
        </section>

        {/* Filter Section */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Filter by Period</h2>
          <div className={styles.filterTabs}>
            <button
              className={`${styles.filterTab} ${filterPeriod === 'day' ? styles.filterTabActive : ''}`}
              onClick={() => setFilterPeriod('day')}
            >
              Day
            </button>
            <button
              className={`${styles.filterTab} ${filterPeriod === 'month' ? styles.filterTabActive : ''}`}
              onClick={() => setFilterPeriod('month')}
            >
              Month
            </button>
            <button
              className={`${styles.filterTab} ${filterPeriod === 'year' ? styles.filterTabActive : ''}`}
              onClick={() => setFilterPeriod('year')}
            >
              Year
            </button>
          </div>
        </section>

        {/* Statistics Section */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>{formatPeriodLabel()}</h2>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <Clock size={20} className={styles.statIcon} />
              <div className={styles.statContent}>
                <div className={styles.statValue}>{stats.totalHours}</div>
                <div className={styles.statLabel}>Hours</div>
              </div>
            </div>
            <div className={styles.statCard}>
              <Clock size={20} className={styles.statIcon} />
              <div className={styles.statContent}>
                <div className={styles.statValue}>{stats.totalMinutes % 60}</div>
                <div className={styles.statLabel}>Minutes</div>
              </div>
            </div>
            <div className={styles.statCard}>
              <Calendar size={20} className={styles.statIcon} />
              <div className={styles.statContent}>
                <div className={styles.statValue}>{stats.totalDays}</div>
                <div className={styles.statLabel}>Days Read</div>
              </div>
            </div>
            <div className={styles.statCard}>
              <TrendingUp size={20} className={styles.statIcon} />
              <div className={styles.statContent}>
                <div className={styles.statValue}>
                  {stats.totalDays > 0 ? Math.round(stats.totalMinutes / stats.totalDays) : 0}
                </div>
                <div className={styles.statLabel}>Avg Minutes/Day</div>
              </div>
            </div>
          </div>
        </section>

        {/* Daily Breakdown */}
        {stats.filteredDates.length > 0 && (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Daily Breakdown</h2>
            <div className={styles.dailyList}>
              {stats.filteredDates.map(dateKey => {
                const date = new Date(dateKey);
                const minutes = stats.sessionsByDate.get(dateKey) || 0;
                const hours = Math.floor(minutes / 60);
                const mins = minutes % 60;
                
                return (
                  <motion.div
                    key={dateKey}
                    className={styles.dailyItem}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className={styles.dailyDate}>
                      {date.toLocaleDateString('en-US', { 
                        weekday: 'short', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </div>
                    <div className={styles.dailyTime}>
                      {hours > 0 && <span>{hours}h </span>}
                      {mins > 0 && <span>{mins}m</span>}
                      {minutes === 0 && <span>0m</span>}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </section>
        )}

        {stats.filteredDates.length === 0 && (
          <div className={styles.emptyState}>
            <Clock size={48} />
            <p>No reading data for this period</p>
          </div>
        )}
      </div>
    </div>
  );
}
