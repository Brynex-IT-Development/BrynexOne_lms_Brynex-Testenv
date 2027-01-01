import { useEffect } from 'react';
import './NewYearSplash.css';

/**
 * Returns true strictly during January 1–7 of every year.
 */
export const isNewYearCelebrationPeriod = (date = new Date()) =>
  date.getMonth() === 0 && date.getDate() >= 1 && date.getDate() <= 7;

const NewYearSplash = ({ fadeOut, onDismiss }) => {
  const year = new Date().getFullYear();
  const prevYear = year - 1;
  const yearStr = String(year);
  const prevYearStr = String(prevYear);

  // Prefix digits (e.g. "202") and rolling final digit (e.g. "6" -> "7")
  const prefixDigits = yearStr.slice(0, -1).split('');
  const oldLastDigit = prevYearStr.slice(-1);
  const newLastDigit = yearStr.slice(-1);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onDismiss) onDismiss();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss]);

  return (
    <div
      className={`brynex-splash-overlay brynex-ny-overlay ${fadeOut ? 'fade-out' : ''}`}
      onClick={onDismiss}
      role="status"
      aria-label={`Happy New Year ${year} — Loading Brynex One`}
    >
      {/* Subtle corner brand emblem (no navbar) */}
      <div className="brynex-ny-corner-brand">
        <img src="/logo.png" alt="Brynex One" className="brynex-ny-corner-logo select-none" />
        <span className="brynex-ny-corner-name">BRYNEX ONE</span>
      </div>

      {/* 3D Porcelain Winter & Celebration Illustration (Right / Bottom-Right) */}
      <div className="brynex-ny-scene-wrap" aria-hidden="true">
        <img
          src="/newyear-3d-scene.jpg"
          alt=""
          className="brynex-ny-scene-img select-none"
          draggable={false}
        />
      </div>

      {/* Left / Center-Left Typography Hero matching reference */}
      <div className="brynex-ny-layout">
        <div className="brynex-ny-hero">
          <p className="brynex-ny-kicker">HAPPY NEW YEAR</p>

          <div className="brynex-ny-year-display" aria-label={yearStr}>
            {prefixDigits.map((digit, idx) => (
              <span
                key={`p-${idx}`}
                className="brynex-ny-num-wrap"
                style={{ '--idx': idx, zIndex: idx + 1 }}
              >
                <span className="brynex-ny-num" data-digit={digit}>
                  {digit}
                </span>
              </span>
            ))}

            {/* Animated rolling final digit (e.g. 6 -> 7) */}
            <span
              className="brynex-ny-num-wrap brynex-ny-num-roller"
              style={{ '--idx': prefixDigits.length, zIndex: prefixDigits.length + 1 }}
            >
              <span className="brynex-ny-num brynex-ny-num-ghost" aria-hidden="true">
                {newLastDigit}
              </span>
              <span className="brynex-ny-num brynex-ny-num-old" aria-hidden="true">
                {oldLastDigit}
              </span>
              <span className="brynex-ny-num brynex-ny-num-new">
                {newLastDigit}
              </span>

              {/* Subtle celebratory sparkle ticks popping off the new digit */}
              <span className="brynex-ny-pop-spark s1" aria-hidden="true" />
              <span className="brynex-ny-pop-spark s2" aria-hidden="true" />
              <span className="brynex-ny-pop-spark s3" aria-hidden="true" />
            </span>
          </div>

          <p className="brynex-ny-quote">
            “MAY YOU HAVE A<br />
            PROSPEROUS NEW YEAR.”
          </p>

          {/* Subtle clean loading indicator */}
          <div className="brynex-ny-loader-wrap">
            <div className="brynex-ny-loader-track">
              <div className="brynex-ny-loader-bar" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default NewYearSplash;
