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
        {/* Subtle floating festive balloons */}
        <div className="brynex-ny-balloons">
          <svg className="brynex-ny-balloon b1" viewBox="0 0 64 118" fill="none">
            <defs>
              <radialGradient id="nyBalloonGold" cx="35%" cy="28%" r="65%">
                <stop offset="0%" stopColor="#fff7d6" />
                <stop offset="45%" stopColor="#e2b955" />
                <stop offset="100%" stopColor="#b58328" />
              </radialGradient>
            </defs>
            <path d="M32 72 C29 86, 36 96, 31 114" stroke="#b58328" strokeWidth="1.2" strokeOpacity="0.65" strokeLinecap="round" />
            <ellipse cx="32" cy="36" rx="24" ry="29" fill="url(#nyBalloonGold)" />
            <ellipse cx="23" cy="24" rx="5.5" ry="9" transform="rotate(-18 23 24)" fill="#ffffff" fillOpacity="0.45" />
            <path d="M28 65 L36 65 L34 71 L30 71 Z" fill="#b58328" />
          </svg>

          <svg className="brynex-ny-balloon b2" viewBox="0 0 64 118" fill="none">
            <defs>
              <radialGradient id="nyBalloonRed" cx="34%" cy="28%" r="68%">
                <stop offset="0%" stopColor="#f27a6b" />
                <stop offset="48%" stopColor="#c93b2b" />
                <stop offset="100%" stopColor="#8d2217" />
              </radialGradient>
            </defs>
            <path d="M32 72 C36 86, 28 98, 33 114" stroke="#a63326" strokeWidth="1.2" strokeOpacity="0.55" strokeLinecap="round" />
            <ellipse cx="32" cy="36" rx="23" ry="28" fill="url(#nyBalloonRed)" />
            <ellipse cx="23" cy="24" rx="5" ry="8.5" transform="rotate(-18 23 24)" fill="#ffffff" fillOpacity="0.38" />
            <path d="M28 64 L36 64 L34 70 L30 70 Z" fill="#9c291d" />
          </svg>

          <svg className="brynex-ny-balloon b3" viewBox="0 0 64 118" fill="none">
            <defs>
              <radialGradient id="nyBalloonPearl" cx="35%" cy="28%" r="68%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="55%" stopColor="#f2efe9" />
                <stop offset="100%" stopColor="#d2cdc4" />
              </radialGradient>
            </defs>
            <path d="M32 72 C30 88, 35 98, 31 114" stroke="#9b958b" strokeWidth="1.15" strokeOpacity="0.55" strokeLinecap="round" />
            <ellipse cx="32" cy="36" rx="21" ry="26" fill="url(#nyBalloonPearl)" />
            <ellipse cx="23" cy="24" rx="4.5" ry="7.5" transform="rotate(-18 23 24)" fill="#ffffff" fillOpacity="0.7" />
            <path d="M29 62 L35 62 L33.5 67.5 L30.5 67.5 Z" fill="#c7c1b7" />
          </svg>
        </div>

        {/* Subtle twinkling 4-point stars */}
        <div className="brynex-ny-stars">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <svg key={n} className={`brynex-ny-star st-${n}`} viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 1 L14.4 9.6 L23 12 L14.4 14.4 L12 23 L9.6 14.4 L1 12 L9.6 9.6 Z" />
            </svg>
          ))}
        </div>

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
