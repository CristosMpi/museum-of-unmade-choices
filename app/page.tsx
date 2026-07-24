"use client";

import { useEffect, useRef, useState } from "react";

type Phase = "intro" | "live" | "archive";
type Point = { x: number; y: number; t: number };
type GhostPath = {
  points: Point[];
  angle: number;
  curve: number;
  speed: number;
  alpha: number;
  born: number;
  committed: boolean;
};
type Pulse = { x: number; y: number; born: number };
type VisitStats = {
  commitments: number;
  hesitations: number;
  alternatives: number;
  distance: number;
};

const EMPTY_STATS: VisitStats = {
  commitments: 0,
  hesitations: 0,
  alternatives: 0,
  distance: 0,
};

const TAU = Math.PI * 2;

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<Phase>("intro");
  const pausedRef = useRef(false);
  const soundRef = useRef(true);
  const replayingRef = useRef(false);
  const replayProgressRef = useRef(1);
  const pointerRef = useRef({ x: 0, y: 0, active: false, lastMove: 0 });
  const pathRef = useRef<Point[]>([]);
  const ghostsRef = useRef<GhostPath[]>([]);
  const pulsesRef = useRef<Pulse[]>([]);
  const statsRef = useRef<VisitStats>({ ...EMPTY_STATS });
  const statsUpdateRef = useRef(0);
  const hesitationRef = useRef(0);
  const branchCooldownRef = useRef(0);
  const startTimeRef = useRef(0);
  const audioRef = useRef<{
    context: AudioContext;
    master: GainNode;
    drone: OscillatorNode;
    droneGain: GainNode;
  } | null>(null);

  const [phase, setPhase] = useState<Phase>("intro");
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(true);
  const [replaying, setReplaying] = useState(false);
  const [stats, setStats] = useState<VisitStats>({ ...EMPTY_STATS });
  const [elapsed, setElapsed] = useState(0);
  const [visitNumber] = useState(() =>
    Math.floor(10000 + Math.random() * 89999).toString(),
  );

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    soundRef.current = sound;
    const audio = audioRef.current;
    if (audio) {
      audio.master.gain.setTargetAtTime(
        sound ? 0.09 : 0,
        audio.context.currentTime,
        0.08,
      );
    }
  }, [sound]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let frame = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let lastFrame = performance.now();

    const resize = () => {
      const previousWidth = width;
      const previousHeight = height;
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (previousWidth && previousHeight && pathRef.current.length) {
        const sx = width / previousWidth;
        const sy = height / previousHeight;
        const scalePoint = (point: Point) => {
          point.x *= sx;
          point.y *= sy;
        };
        pathRef.current.forEach(scalePoint);
        ghostsRef.current.forEach((ghost) => ghost.points.forEach(scalePoint));
        pulsesRef.current.forEach((pulse) => {
          pulse.x *= sx;
          pulse.y *= sy;
        });
      }

      if (!pointerRef.current.active) {
        pointerRef.current.x = width * 0.5;
        pointerRef.current.y = height * 0.52;
      }
    };

    const seedIntroGhosts = () => {
      if (ghostsRef.current.length) return;
      const origin = { x: width * 0.54, y: height * 0.55, t: performance.now() };
      for (let i = 0; i < 10; i += 1) {
        ghostsRef.current.push({
          points: [{ ...origin }],
          angle: -1.4 + (i / 9) * 2.8,
          curve: (Math.random() - 0.5) * 0.035,
          speed: 0.45 + Math.random() * 0.55,
          alpha: 0.12 + Math.random() * 0.12,
          born: 0,
          committed: false,
        });
      }
    };

    const line = (
      points: Point[],
      stroke: string,
      lineWidth: number,
      visibleCount = points.length,
    ) => {
      const count = Math.min(points.length, visibleCount);
      if (count < 2) return;
      context.beginPath();
      context.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < count - 1; index += 1) {
        const current = points[index];
        const next = points[index + 1];
        context.quadraticCurveTo(
          current.x,
          current.y,
          (current.x + next.x) * 0.5,
          (current.y + next.y) * 0.5,
        );
      }
      const last = points[count - 1];
      context.lineTo(last.x, last.y);
      context.strokeStyle = stroke;
      context.lineWidth = lineWidth;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.stroke();
    };

    const drawDust = (now: number) => {
      context.fillStyle = "rgba(238, 234, 224, 0.18)";
      for (let index = 0; index < 42; index += 1) {
        const x =
          ((Math.sin(index * 928.31) * 0.5 + 0.5) * width +
            Math.sin(now * 0.00007 + index) * 8) %
          width;
        const y =
          ((Math.sin(index * 311.72) * 0.5 + 0.5) * height +
            Math.cos(now * 0.00005 + index) * 6) %
          height;
        context.fillRect(x, y, index % 7 === 0 ? 1.2 : 0.65, 0.65);
      }
    };

    const animate = (now: number) => {
      const delta = Math.min((now - lastFrame) / 16.67, 2);
      lastFrame = now;
      frame = requestAnimationFrame(animate);

      context.clearRect(0, 0, width, height);
      const field = context.createRadialGradient(
        width * 0.52,
        height * 0.48,
        20,
        width * 0.52,
        height * 0.48,
        Math.max(width, height) * 0.72,
      );
      field.addColorStop(0, "#171814");
      field.addColorStop(0.56, "#10110e");
      field.addColorStop(1, "#090a08");
      context.fillStyle = field;
      context.fillRect(0, 0, width, height);
      drawDust(now);

      if (phaseRef.current === "intro") seedIntroGhosts();

      const canGrow =
        !pausedRef.current &&
        (phaseRef.current !== "archive" || replayingRef.current);
      const replayLimit = replayingRef.current
        ? Math.max(2, Math.floor(pathRef.current.length * replayProgressRef.current))
        : pathRef.current.length;

      if (canGrow && !replayingRef.current) {
        ghostsRef.current.forEach((ghost) => {
          const previous = ghost.points[ghost.points.length - 1];
          if (
            !previous ||
            ghost.points.length > 220 ||
            previous.x < -80 ||
            previous.x > width + 80 ||
            previous.y < -80 ||
            previous.y > height + 80
          ) {
            return;
          }
          ghost.angle +=
            ghost.curve * delta +
            Math.sin(now * 0.001 + ghost.born * 0.01) * 0.002;
          const speed = ghost.speed * delta;
          ghost.points.push({
            x: previous.x + Math.cos(ghost.angle) * speed,
            y: previous.y + Math.sin(ghost.angle) * speed,
            t: now,
          });
        });
      }

      ghostsRef.current.forEach((ghost, index) => {
        const age =
          phaseRef.current === "intro"
            ? 1
            : Math.min(1, Math.max(0.08, (now - ghost.born) / 850));
        const replayVisible =
          !replayingRef.current ||
          ghost.born - startTimeRef.current <=
            replayProgressRef.current *
              Math.max(1, now - startTimeRef.current);
        if (!replayVisible) return;
        const alpha = ghost.alpha * age;
        const lavender = index % 3 === 0;
        line(
          ghost.points,
          lavender
            ? `rgba(169, 156, 255, ${alpha})`
            : `rgba(238, 234, 224, ${alpha})`,
          ghost.committed ? 1.2 : 0.72,
        );
        const end = ghost.points[ghost.points.length - 1];
        if (end && ghost.points.length > 5) {
          context.beginPath();
          context.arc(end.x, end.y, ghost.committed ? 2.2 : 1.2, 0, TAU);
          context.fillStyle = ghost.committed
            ? "rgba(200,255,61,.8)"
            : `rgba(169,156,255,${Math.min(alpha * 2, 0.65)})`;
          context.fill();
        }
      });

      const mainPath = pathRef.current;
      if (mainPath.length > 1) {
        context.save();
        context.shadowColor = "rgba(238, 234, 224, .4)";
        context.shadowBlur = 7;
        line(
          mainPath,
          "rgba(244, 241, 232, .92)",
          1.65,
          replayLimit,
        );
        context.restore();

        const visibleEnd = mainPath[Math.max(0, replayLimit - 1)];
        if (visibleEnd) {
          context.beginPath();
          context.arc(visibleEnd.x, visibleEnd.y, 2.7, 0, TAU);
          context.fillStyle = "#f4f1e8";
          context.fill();
        }
      }

      pulsesRef.current = pulsesRef.current.filter((pulse) => now - pulse.born < 1900);
      pulsesRef.current.forEach((pulse) => {
        const progress = (now - pulse.born) / 1900;
        const radius = 4 + progress * 70;
        context.beginPath();
        context.arc(pulse.x, pulse.y, radius, 0, TAU);
        context.strokeStyle = `rgba(200, 255, 61, ${0.8 * (1 - progress)})`;
        context.lineWidth = 1.2;
        context.stroke();
        context.beginPath();
        context.arc(pulse.x, pulse.y, 3 + (1 - progress) * 3, 0, TAU);
        context.fillStyle = `rgba(200, 255, 61, ${1 - progress * 0.7})`;
        context.fill();
      });

      const pointer = pointerRef.current;
      if (phaseRef.current === "live" && pointer.active && !replayingRef.current) {
        const idle = now - pointer.lastMove;
        context.beginPath();
        context.arc(
          pointer.x,
          pointer.y,
          12 + Math.min(idle / 80, 11),
          0,
          TAU,
        );
        context.strokeStyle =
          idle > 650
            ? "rgba(200,255,61,.5)"
            : "rgba(238,234,224,.22)";
        context.lineWidth = 0.8;
        context.stroke();

        if (
          idle > 700 &&
          idle < 4000 &&
          now - hesitationRef.current > 1150 &&
          !pausedRef.current
        ) {
          hesitationRef.current = now;
          statsRef.current.hesitations += 1;
          spawnGhosts(pointer.x, pointer.y, 5, now, Math.random() * TAU);
          syncStats(now);
          playWhisper();
        }
      }

      if (replayingRef.current && !pausedRef.current) {
        replayProgressRef.current += 0.0022 * delta;
        if (replayProgressRef.current >= 1) {
          replayProgressRef.current = 1;
          replayingRef.current = false;
          setReplaying(false);
          setPaused(true);
        }
      }
    };

    resize();
    window.addEventListener("resize", resize);
    frame = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  useEffect(() => {
    if (phase !== "live" || !startTimeRef.current || replaying) return;
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((performance.now() - startTimeRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, replaying]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (phaseRef.current !== "live") return;
      if (event.key.toLowerCase() === "m") setSound((current) => !current);
      if (event.key.toLowerCase() === "p") {
        setPaused((current) => !current);
      }
      if (event.code === "Space") {
        event.preventDefault();
        commitAt(pointerRef.current.x, pointerRef.current.y);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const syncStats = (now = performance.now()) => {
    if (now - statsUpdateRef.current > 120) {
      statsUpdateRef.current = now;
      setStats({ ...statsRef.current });
    }
  };

  const spawnGhosts = (
    x: number,
    y: number,
    count: number,
    now: number,
    baseAngle: number,
  ) => {
    for (let index = 0; index < count; index += 1) {
      const spread = count === 1 ? 0 : (index / (count - 1) - 0.5) * 2.2;
      ghostsRef.current.push({
        points: [{ x, y, t: now }],
        angle: baseAngle + spread + (Math.random() - 0.5) * 0.28,
        curve: (Math.random() - 0.5) * 0.045,
        speed: 0.55 + Math.random() * 0.8,
        alpha: 0.18 + Math.random() * 0.25,
        born: now,
        committed: false,
      });
    }
    if (ghostsRef.current.length > 160) {
      ghostsRef.current.splice(0, ghostsRef.current.length - 160);
    }
    statsRef.current.alternatives += count;
  };

  const startAudio = () => {
    if (audioRef.current) {
      void audioRef.current.context.resume();
      return;
    }
    const AudioContextClass =
      window.AudioContext ||
      (
        window as typeof window & {
          webkitAudioContext?: typeof AudioContext;
        }
      ).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const master = context.createGain();
    const droneGain = context.createGain();
    const drone = context.createOscillator();
    const filter = context.createBiquadFilter();
    master.gain.value = soundRef.current ? 0.09 : 0;
    droneGain.gain.value = 0.045;
    drone.type = "sine";
    drone.frequency.value = 54;
    filter.type = "lowpass";
    filter.frequency.value = 380;
    drone.connect(filter);
    filter.connect(droneGain);
    droneGain.connect(master);
    master.connect(context.destination);
    drone.start();
    audioRef.current = { context, master, drone, droneGain };
  };

  const playTone = (frequency: number, duration: number, gain = 0.055) => {
    const audio = audioRef.current;
    if (!audio || !soundRef.current) return;
    const oscillator = audio.context.createOscillator();
    const volume = audio.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, audio.context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(
      frequency * 1.45,
      audio.context.currentTime + duration,
    );
    volume.gain.setValueAtTime(gain, audio.context.currentTime);
    volume.gain.exponentialRampToValueAtTime(
      0.0001,
      audio.context.currentTime + duration,
    );
    oscillator.connect(volume);
    volume.connect(audio.master);
    oscillator.start();
    oscillator.stop(audio.context.currentTime + duration);
  };

  const playWhisper = () => {
    playTone(140 + Math.random() * 60, 0.8, 0.018);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      phaseRef.current !== "live" ||
      pausedRef.current ||
      replayingRef.current
    ) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const now = performance.now();
    const previous = pathRef.current[pathRef.current.length - 1];
    pointerRef.current = { x, y, active: true, lastMove: now };

    if (!previous) {
      pathRef.current.push({ x, y, t: now });
      return;
    }

    const distance = Math.hypot(x - previous.x, y - previous.y);
    if (distance < 2.3) return;
    pathRef.current.push({ x, y, t: now });
    statsRef.current.distance += distance;

    const audio = audioRef.current;
    if (audio && soundRef.current) {
      const pitch = 48 + (1 - y / Math.max(1, rect.height)) * 70;
      audio.drone.frequency.setTargetAtTime(
        pitch,
        audio.context.currentTime,
        0.12,
      );
      audio.droneGain.gain.setTargetAtTime(
        0.025 + Math.min(distance / 200, 0.035),
        audio.context.currentTime,
        0.1,
      );
    }

    const points = pathRef.current;
    if (points.length > 4 && now - branchCooldownRef.current > 280) {
      const older = points[points.length - 4];
      const a1 = Math.atan2(previous.y - older.y, previous.x - older.x);
      const a2 = Math.atan2(y - previous.y, x - previous.x);
      const turn = Math.abs(Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1)));
      if (turn > 0.58) {
        branchCooldownRef.current = now;
        spawnGhosts(previous.x, previous.y, 2, now, a1);
        syncStats(now);
      }
    }
    if (pathRef.current.length > 1800) pathRef.current.shift();
    syncStats(now);
  };

  const commitAt = (x: number, y: number) => {
    if (
      phaseRef.current !== "live" ||
      pausedRef.current ||
      replayingRef.current
    ) {
      return;
    }
    const now = performance.now();
    pulsesRef.current.push({ x, y, born: now });
    const points = pathRef.current;
    let direction = -Math.PI * 0.25;
    if (points.length > 1) {
      const a = points[points.length - 2];
      const b = points[points.length - 1];
      direction = Math.atan2(b.y - a.y, b.x - a.x);
    }
    spawnGhosts(x, y, 7, now, direction + Math.PI);
    ghostsRef.current.slice(-7).forEach((ghost, index) => {
      ghost.committed = index === 3;
    });
    statsRef.current.commitments += 1;
    syncStats(now);
    playTone(260 + statsRef.current.commitments * 18, 1.25, 0.085);
  };

  const beginVisit = () => {
    pathRef.current = [];
    ghostsRef.current = [];
    pulsesRef.current = [];
    statsRef.current = { ...EMPTY_STATS };
    pointerRef.current.active = false;
    startTimeRef.current = performance.now();
    setElapsed(0);
    setStats({ ...EMPTY_STATS });
    setPaused(false);
    pausedRef.current = false;
    setPhase("live");
    phaseRef.current = "live";
    startAudio();
  };

  const archiveVisit = () => {
    if (pathRef.current.length < 2) {
      const centerX = window.innerWidth * 0.5;
      const centerY = window.innerHeight * 0.5;
      pathRef.current.push(
        { x: centerX - 1, y: centerY, t: performance.now() },
        { x: centerX + 1, y: centerY, t: performance.now() },
      );
    }
    syncStats(performance.now() + 1000);
    setPaused(true);
    pausedRef.current = true;
    setPhase("archive");
    phaseRef.current = "archive";
    playTone(196, 1.8, 0.07);
  };

  const replayVisit = () => {
    replayProgressRef.current = 0;
    replayingRef.current = true;
    setReplaying(true);
    setPaused(false);
    pausedRef.current = false;
    setPhase("live");
    phaseRef.current = "live";
  };

  const downloadPortrait = () => {
    const source = canvasRef.current;
    if (!source) return;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = 1800;
    exportCanvas.height = 1200;
    const context = exportCanvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#0a0b09";
    context.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    context.drawImage(source, 0, 0, exportCanvas.width, 1010);
    context.fillStyle = "#eeeae0";
    context.font = "600 46px Arial, sans-serif";
    context.fillText("MUSEUM OF UNMADE CHOICES", 74, 1080);
    context.fillStyle = "#9a9c91";
    context.font = "22px Arial, sans-serif";
    context.fillText(
      `PORTRAIT ${visitNumber}  /  ${statsRef.current.commitments} COMMITMENTS  /  ${statsRef.current.alternatives} GHOST PATHS`,
      76,
      1130,
    );
    context.fillStyle = "#c8ff3d";
    context.fillRect(1645, 1052, 80, 8);
    const link = document.createElement("a");
    link.download = `unmade-choices-${visitNumber}.png`;
    link.href = exportCanvas.toDataURL("image/png");
    link.click();
  };

  const formatTime = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60)
      .toString()
      .padStart(2, "0");
    const seconds = (totalSeconds % 60).toString().padStart(2, "0");
    return `${minutes}:${seconds}`;
  };

  const distanceLabel =
    stats.distance < 1000
      ? `${Math.round(stats.distance)} px`
      : `${(stats.distance / 1000).toFixed(1)}k px`;

  return (
    <main className={`museum phase-${phase}`}>
      <canvas
        ref={canvasRef}
        className="choice-field"
        onPointerMove={handlePointerMove}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const rect = event.currentTarget.getBoundingClientRect();
          pointerRef.current = {
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
            active: true,
            lastMove: performance.now(),
          };
          commitAt(pointerRef.current.x, pointerRef.current.y);
        }}
        onPointerLeave={() => {
          pointerRef.current.active = false;
        }}
        aria-label="Interactive decision field. Move your pointer to draw a path, pause to create alternatives, and click to commit."
      />
      <div className="grain" aria-hidden="true" />

      <header className="museum-header">
        <div className="identity">
          <span className="identity-mark">M</span>
          <span>
            Museum of
            <br />
            Unmade Choices
          </span>
        </div>
        <div className="exhibit-label">
          <span>EXHIBITION 01</span>
          <span className="desktop-only">BEHAVIORAL GENERATIVE ART</span>
        </div>
        <div className="header-status">
          {phase === "live" ? (
            <>
              <span className={`live-dot ${paused ? "is-paused" : ""}`} />
              {replaying ? "REPLAYING" : paused ? "SUSPENDED" : "OBSERVING"}
            </>
          ) : (
            "OPEN ACCESS"
          )}
        </div>
      </header>

      {phase === "intro" && (
        <section className="intro-panel" aria-labelledby="exhibition-title">
          <div className="eyebrow">
            AN INTERACTIVE PORTRAIT OF THE PATHS YOU DIDN&apos;T TAKE
          </div>
          <h1 id="exhibition-title">
            Museum of
            <br />
            <em>Unmade</em> Choices
          </h1>
          <div className="intro-bottom">
            <p className="intro-copy">
              Your movement leaves one visible route. Every pause, turn, and
              commitment teaches the system to imagine what else might have
              happened.
            </p>
            <button className="enter-button" onClick={beginVisit}>
              <span>ENTER THE EXHIBITION</span>
              <span aria-hidden="true">↗</span>
            </button>
            <div className="ritual">
              <span>MOVE TO CHOOSE</span>
              <span>PAUSE TO MULTIPLY</span>
              <span>CLICK TO COMMIT</span>
            </div>
          </div>
          <div className="intro-index" aria-hidden="true">
            01
          </div>
        </section>
      )}

      {phase === "live" && (
        <>
          <aside className="live-instruction">
            <span className="label">CURRENT INSTRUCTION</span>
            <p>
              {replaying
                ? "Watch the choices return in the order they were made."
                : paused
                  ? "Time is suspended. Your ghosts are waiting."
                  : "Do not try to draw. Simply decide where to go."}
            </p>
          </aside>

          <aside className="metrics" aria-live="polite">
            <div>
              <span className="metric-value">
                {stats.alternatives.toString().padStart(2, "0")}
              </span>
              <span className="metric-label">GHOST PATHS</span>
            </div>
            <div>
              <span className="metric-value">
                {stats.hesitations.toString().padStart(2, "0")}
              </span>
              <span className="metric-label">HESITATIONS</span>
            </div>
            <div>
              <span className="metric-value accent">
                {stats.commitments.toString().padStart(2, "0")}
              </span>
              <span className="metric-label">COMMITMENTS</span>
            </div>
          </aside>

          <div className="timeline">
            <span>{formatTime(elapsed)}</span>
            <div className="timeline-track">
              <span />
            </div>
            <span>{distanceLabel}</span>
          </div>

          <nav className="experience-controls" aria-label="Experience controls">
            <button
              onClick={() => setSound((current) => !current)}
              aria-pressed={sound}
              title="Toggle sound (M)"
            >
              SOUND {sound ? "ON" : "OFF"}
            </button>
            <button
              onClick={() => setPaused((current) => !current)}
              aria-pressed={paused}
              disabled={replaying}
              title="Pause or continue (P)"
            >
              {paused ? "CONTINUE" : "PAUSE"}
            </button>
            <button
              className="archive-button"
              onClick={archiveVisit}
              disabled={replaying}
            >
              COMPLETE PORTRAIT <span aria-hidden="true">↗</span>
            </button>
          </nav>
        </>
      )}

      {phase === "archive" && (
        <section className="archive-panel" aria-labelledby="archive-title">
          <div className="archive-card">
            <span className="archive-kicker">
              DECISION PORTRAIT · NO. {visitNumber}
            </span>
            <h2 id="archive-title">
              This is what
              <br />
              <em>almost</em> happened.
            </h2>
            <p>
              One path was lived. {stats.alternatives} alternatives were
              imagined around it. None are mistakes; they are evidence that a
              choice occurred.
            </p>

            <dl className="archive-stats">
              <div>
                <dt>Time observed</dt>
                <dd>{formatTime(elapsed)}</dd>
              </div>
              <div>
                <dt>Distance travelled</dt>
                <dd>{distanceLabel}</dd>
              </div>
              <div>
                <dt>Times you paused</dt>
                <dd>{stats.hesitations}</dd>
              </div>
              <div>
                <dt>Times you committed</dt>
                <dd>{stats.commitments}</dd>
              </div>
            </dl>

            <div className="archive-actions">
              <button className="primary-action" onClick={downloadPortrait}>
                SAVE PORTRAIT <span aria-hidden="true">↓</span>
              </button>
              <button onClick={replayVisit}>REPLAY THE PATH</button>
              <button className="text-action" onClick={beginVisit}>
                BEGIN A NEW VISIT
              </button>
            </div>
          </div>
          <div className="archive-caption">
            <span>GENERATED LOCALLY IN YOUR BROWSER</span>
            <span>NOTHING WAS REMEMBERED BUT THE ART</span>
          </div>
        </section>
      )}

      <div className="edge-index edge-left" aria-hidden="true">
        <span>HTA · 2026</span>
      </div>
      <div className="edge-index edge-right" aria-hidden="true">
        <span>EVERY DECISION LEAVES A GHOST</span>
      </div>
    </main>
  );
}
