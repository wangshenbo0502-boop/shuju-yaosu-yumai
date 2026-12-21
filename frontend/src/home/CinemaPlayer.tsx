import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, ArrowLeft, AlertCircle } from 'lucide-react';

interface CinemaPlayerProps {
  open: boolean;
  onClose: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Pure IMAX-Grade 16:9 Cinema Experience for the User's Original 2K60 Chongqing Film.
 * - Loads strictly on demand; pauses 3D rendering completely while open.
 * - Preserves original 16:9 framing, soundtrack, and built-in bilingual subtitles.
 * - Stage-readable controls (20px) auto-fade cleanly after 2.2s idle.
 */
export const CinemaPlayer: React.FC<CinemaPlayerProps> = ({ open, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(61.5);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 2200);
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  const stopAndClose = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.muted = true;
      v.currentTime = 0;
    }
    onClose();
  }, [onClose]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setPlaying(false);
    }
    revealControls();
  }, [revealControls]);

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    revealControls();
  }, [revealControls]);

  useEffect(() => {
    if (!open) return;
    setMediaError(null);
    setControlsVisible(true);
    scheduleHide();

    const v = videoRef.current;
    if (v) {
      v.muted = false;
      setMuted(false);
      v.currentTime = 0;
      const playPromise = v.play();
      if (playPromise) {
        playPromise
          .then(() => setPlaying(true))
          .catch(() => {
            v.muted = true;
            setMuted(true);
            void v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
          });
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopAndClose();
      } else if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else {
        revealControls();
      }
    };

    const onVisibility = () => {
      const vid = videoRef.current;
      if (document.hidden && vid && !vid.paused) {
        vid.pause();
        setPlaying(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      const vid = videoRef.current;
      if (vid) {
        vid.pause();
        vid.muted = true;
      }
    };
  }, [open, revealControls, scheduleHide, stopAndClose, toggleMute, togglePlay]);

  if (!open) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="重庆城市影像沉浸播放"
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      className="fixed inset-0 z-[100] bg-[#020509] flex items-center justify-center select-none animate-[ym-fade-up_360ms_var(--ym-ease-cinematic)]"
    >
      {!mediaError ? (
        <video
          ref={videoRef}
          src="./visual/chongqing-film.mp4"
          poster="./visual/film-poster.webp"
          playsInline
          preload="auto"
          onClick={togglePlay}
          onLoadedMetadata={(e) => {
            const vid = e.currentTarget;
            if (Number.isFinite(vid.duration) && vid.duration > 0) setDuration(vid.duration);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={stopAndClose}
          onError={() =>
            setMediaError('本地城市影像文件暂不可用，三维山城与全站分析功能不受影响。')
          }
          className="w-full h-full object-contain cursor-pointer"
        />
      ) : (
        <div className="max-w-2xl mx-auto px-10 py-12 rounded-3xl ym-stage-glass text-center flex flex-col items-center gap-6 text-[#F7F3EB]">
          <AlertCircle className="w-14 h-14 text-[#E5A33C]" />
          <h2 className="ym-font-display text-[36px] font-bold">城市影像暂不可播放</h2>
          <p className="text-[22px] text-[#EFE8DC]/80 leading-relaxed">{mediaError}</p>
          <button
            type="button"
            onClick={stopAndClose}
            className="ym-button ym-button-primary mt-2"
          >
            <ArrowLeft className="w-5 h-5" />
            返回长卷
          </button>
        </div>
      )}

      {/* Ephemeral Top Controls (Auto-fade cleanly during immersion) */}
      {!mediaError && (
        <div
          className={`fixed top-8 left-9 right-9 flex items-center justify-between pointer-events-none transition-opacity duration-400 ${
            controlsVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <button
            type="button"
            onClick={stopAndClose}
            onFocus={revealControls}
            className="pointer-events-auto inline-flex items-center gap-3 px-6 py-3 rounded-full bg-black/58 hover:bg-black/82 text-[#F8F4EC] border border-white/22 backdrop-blur-xl text-[20px] font-semibold cursor-pointer transition-all"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>返回长卷（Esc）</span>
          </button>

          <div className="hidden md:inline-flex items-center px-5 py-2.5 rounded-full bg-black/48 border border-white/14 text-[18px] text-[#EFE8DC]/82 backdrop-blur-lg">
            重庆城市影像 · 作者：欧泡也很凶（AI 生成）
          </div>
        </div>
      )}

      {/* Ephemeral Minimal Scrubber */}
      {!mediaError && (
        <div
          className={`fixed bottom-9 left-1/2 -translate-x-1/2 w-[min(960px,calc(100vw-72px))] px-7 py-5 rounded-3xl bg-black/64 border border-white/16 backdrop-blur-2xl transition-opacity duration-400 ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={togglePlay}
              onFocus={revealControls}
              className="w-13 h-13 rounded-full bg-white/14 hover:bg-white/24 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
              aria-label={playing ? '暂停播放' : '继续播放'}
            >
              {playing ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
            </button>

            <span className="ym-font-mono text-[19px] text-[#F8F4EC]/90 w-[62px] text-right shrink-0">
              {formatTime(currentTime)}
            </span>

            <input
              type="range"
              min={0}
              max={duration || 61.5}
              step={0.1}
              value={currentTime}
              aria-label="播放进度"
              onFocus={revealControls}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (videoRef.current) videoRef.current.currentTime = next;
                setCurrentTime(next);
                revealControls();
              }}
              className="flex-1 h-2 rounded-full accent-[#E5A33C] cursor-pointer"
              style={{
                background: `linear-gradient(90deg, #E5A33C ${progressPct}%, rgba(255,255,255,0.22) ${progressPct}%)`,
              }}
            />

            <span className="ym-font-mono text-[19px] text-[#F8F4EC]/68 w-[62px] shrink-0">
              {formatTime(duration)}
            </span>

            <button
              type="button"
              onClick={toggleMute}
              onFocus={revealControls}
              className="w-13 h-13 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
              aria-label={muted ? '开启原声' : '静音'}
            >
              {muted ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
