// ============================================================
// Lo-Fi Music Generator
// ============================================================

(function () {
  "use strict";

  // ----------------------------------------------------------
  // Seeded PRNG (mulberry32)
  // ----------------------------------------------------------
  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  let rng = mulberry32(42);

  function pick(arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function randRange(lo, hi) {
    return lo + rng() * (hi - lo);
  }

  function randInt(lo, hi) {
    return Math.floor(randRange(lo, hi + 1));
  }

  // ----------------------------------------------------------
  // Music theory helpers
  // ----------------------------------------------------------
  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

  function noteToMidi(name) {
    const match = name.match(/^([A-G]#?)(\d+)$/);
    if (!match) return 60;
    const n = NOTE_NAMES.indexOf(match[1]);
    const oct = parseInt(match[2]);
    return n + (oct + 1) * 12;
  }

  function midiToNote(midi) {
    const n = ((midi % 12) + 12) % 12;
    const oct = Math.floor(midi / 12) - 1;
    return NOTE_NAMES[n] + oct;
  }

  // Build chord from root midi + intervals (semitones)
  function buildChord(rootMidi, intervals) {
    return intervals.map((i) => rootMidi + i);
  }

  // Chord quality definitions (intervals from root)
  const CHORD_TYPES = {
    maj7: [0, 4, 7, 11],
    min7: [0, 3, 7, 10],
    dom7: [0, 4, 7, 10],
    min9: [0, 3, 7, 10, 14],
    maj9: [0, 4, 7, 11, 14],
    dom9: [0, 4, 7, 10, 14],
    dom13: [0, 4, 7, 10, 14, 21],
    min11: [0, 3, 7, 10, 14, 17],
    dim7: [0, 3, 6, 9],
    hdim7: [0, 3, 6, 10], // half-diminished
  };

  // Scale degrees to semitones from root
  const DEGREE_SEMITONES = {
    I: 0, bII: 1, II: 2, bIII: 3, III: 4, IV: 5,
    bV: 6, V: 7, bVI: 8, VI: 9, bVII: 10, VII: 11,
    i: 0, ii: 2, iii: 4, iv: 5, v: 7, vi: 9, vii: 11,
  };

  // Progression templates: each chord is [degree, quality]
  const PROGRESSIONS = {
    classic: [
      [["ii", "min9"], ["V", "dom13"], ["I", "maj9"], ["I", "maj7"]],
      [["I", "maj7"], ["vi", "min7"], ["ii", "min7"], ["V", "dom7"]],
      [["iii", "min7"], ["vi", "min7"], ["ii", "min9"], ["V", "dom13"]],
      [["vi", "min7"], ["IV", "maj7"], ["I", "maj7"], ["V", "dom7"]],
      [["i", "min7"], ["iv", "min7"], ["bVII", "dom7"], ["bIII", "maj7"]],
    ],
    neosoul: [
      [["I", "maj7"], ["II", "dom7"], ["iii", "min7"], ["vi", "min7"]],
      [["I", "maj9"], ["V", "dom13"], ["vi", "min7"], ["IV", "maj7"]],
      [["IV", "maj7"], ["V", "dom7"], ["iii", "min7"], ["vi", "min7"]],
      [["I", "maj7"], ["iii", "min7"], ["IV", "maj7"], ["iv", "min7"]],
    ],
    extended: [
      [["ii", "min9"], ["V", "dom13"], ["I", "maj9"], ["I", "maj9"]],
      [["vi", "min9"], ["ii", "min9"], ["V", "dom13"], ["I", "maj9"]],
      [["I", "maj7"], ["bIII", "maj7"], ["IV", "maj7"], ["iv", "min7"]],
      [["I", "maj7"], ["VI", "dom7"], ["ii", "min7"], ["V", "dom7"]],
      [["i", "min7"], ["bVII", "dom7"], ["bVI", "maj7"], ["V", "dom7"]],
    ],
    modal: [
      [["i", "min7"], ["IV", "dom7"], ["i", "min7"], ["IV", "dom7"]],
      [["I", "maj7"], ["II", "dom7"], ["I", "maj7"], ["II", "dom7"]],
      [["i", "min7"], ["bVI", "maj7"], ["bIII", "maj7"], ["bVII", "dom7"]],
      [["i", "min7"], ["iv", "min7"], ["v", "min7"], ["iv", "min7"]],
    ],
  };

  function getProgressionNotes(prog, rootNote) {
    const rootMidi = noteToMidi(rootNote);
    return prog.map(([deg, quality]) => {
      const semi = DEGREE_SEMITONES[deg] || 0;
      const intervals = CHORD_TYPES[quality] || CHORD_TYPES.maj7;
      return buildChord(rootMidi + semi, intervals);
    });
  }

  // ----------------------------------------------------------
  // Melody generation
  // ----------------------------------------------------------
  function generateMelody(chordNotes, bars, complexity) {
    // chordNotes: array of 4 chords, each an array of midi notes
    // bars: how many 4-bar phrases to generate
    const melody = [];
    const scaleRoot = chordNotes[0][0];

    // Build a scale from chord tones + passing tones
    const chordToneSet = new Set();
    chordNotes.forEach((ch) => ch.forEach((n) => chordToneSet.add(n % 12)));
    const scale = Array.from(chordToneSet).sort((a, b) => a - b);
    // Fill gaps with passing tones
    const fullScale = [];
    for (let i = 0; i < 12; i++) {
      if (scale.includes(i)) fullScale.push(i);
    }
    if (fullScale.length < 5) {
      // Add pentatonic-ish tones
      [0, 2, 4, 7, 9].forEach((n) => {
        const shifted = (scaleRoot % 12 + n) % 12;
        if (!fullScale.includes(shifted)) fullScale.push(shifted);
      });
      fullScale.sort((a, b) => a - b);
    }

    // Motif: short (3-5 note) pattern established in first phrase
    const motifLen = randInt(3, 5);
    const motifIntervals = [];
    for (let i = 0; i < motifLen; i++) {
      motifIntervals.push(pick([-2, -1, 0, 1, 2, 3]));
    }

    let currentNote = scaleRoot + 24; // melody octave (C5-ish)
    const notesPerBar = complexity === "low" ? 4 : complexity === "medium" ? 6 : 8;

    for (let phrase = 0; phrase < bars; phrase++) {
      for (let chordIdx = 0; chordIdx < 4; chordIdx++) {
        const chord = chordNotes[chordIdx % chordNotes.length];
        const chordRoot = chord[0];
        const barNotes = [];

        for (let beat = 0; beat < notesPerBar; beat++) {
          const useMotif = phrase === 0 || (rng() < 0.3 && beat < motifLen);
          const isRest = rng() < 0.15;

          if (isRest) {
            barNotes.push(null);
            continue;
          }

          let nextNote;
          if (useMotif && beat < motifIntervals.length) {
            const interval = motifIntervals[beat];
            const idx = fullScale.indexOf(currentNote % 12);
            const newIdx = ((idx + interval) % fullScale.length + fullScale.length) % fullScale.length;
            nextNote = fullScale[newIdx] + Math.floor(currentNote / 12) * 12;
          } else if (rng() < 0.4) {
            // Target a chord tone
            const target = pick(chord);
            nextNote = target + 24; // bring to melody octave
          } else {
            // Step motion
            const step = pick([-2, -1, 1, 2]);
            nextNote = currentNote + step;
          }

          // Keep in range C4-C6
          while (nextNote < 60) nextNote += 12;
          while (nextNote > 84) nextNote -= 12;

          barNotes.push(nextNote);
          currentNote = nextNote;
        }

        melody.push({ chordIdx, notes: barNotes });
      }
    }

    return melody;
  }

  // ----------------------------------------------------------
  // Drum pattern generation
  // ----------------------------------------------------------
  function generateDrumPattern(complexity) {
    const steps = 16; // 16th notes per bar
    const pattern = { kick: [], snare: [], hihat: [], ghost: [] };

    // Kick: boom-bap style
    const kickPatterns = [
      [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0],
      [1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0],
      [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    ];
    pattern.kick = pick(kickPatterns).slice();

    // Snare: 2 and 4
    pattern.snare = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];

    // Hi-hat
    for (let i = 0; i < steps; i++) {
      if (complexity === "low") {
        pattern.hihat.push(i % 4 === 0 ? 0.8 : 0);
      } else if (complexity === "medium") {
        pattern.hihat.push(i % 2 === 0 ? 0.7 + rng() * 0.3 : rng() < 0.3 ? 0.3 : 0);
      } else {
        pattern.hihat.push(rng() < 0.7 ? 0.4 + rng() * 0.6 : 0);
      }
    }

    // Ghost notes on snare
    for (let i = 0; i < steps; i++) {
      if (pattern.snare[i]) {
        pattern.ghost.push(0);
      } else {
        pattern.ghost.push(rng() < (complexity === "high" ? 0.2 : 0.1) ? 0.2 + rng() * 0.15 : 0);
      }
    }

    return pattern;
  }

  // ----------------------------------------------------------
  // Bass pattern generation
  // ----------------------------------------------------------
  function generateBassPattern(chordNotes, complexity) {
    const patterns = [];
    for (let i = 0; i < chordNotes.length; i++) {
      const chord = chordNotes[i];
      const root = chord[0]; // already in midi
      const fifth = chord[0] + 7;
      const steps = [];

      if (complexity === "low") {
        // Simple whole/half note roots
        steps.push({ step: 0, note: root, dur: "2n", vel: 0.7 });
        steps.push({ step: 8, note: root, dur: "2n", vel: 0.6 });
      } else if (complexity === "medium") {
        steps.push({ step: 0, note: root, dur: "4n", vel: 0.7 });
        steps.push({ step: 4, note: root, dur: "8n", vel: 0.5 });
        if (rng() < 0.5) steps.push({ step: 6, note: fifth, dur: "8n", vel: 0.4 });
        steps.push({ step: 8, note: root, dur: "4n", vel: 0.65 });
        if (rng() < 0.4) steps.push({ step: 12, note: root + 5, dur: "8n", vel: 0.45 });
      } else {
        // Walking-ish bass
        const walkNotes = [root, root + 3, root + 5, root + 7, root + 10];
        for (let s = 0; s < 16; s += 2) {
          if (rng() < 0.7) {
            steps.push({
              step: s,
              note: pick(walkNotes),
              dur: "8n",
              vel: 0.5 + rng() * 0.25,
            });
          }
        }
      }

      patterns.push(steps);
    }
    return patterns;
  }

  // ----------------------------------------------------------
  // Song structure
  // ----------------------------------------------------------
  function generateSongStructure(complexity) {
    // Returns an array of sections with type, duration, and layer config
    const sections = [];
    const totalBars = randInt(48, 64); // ~3-4 min at 80bpm

    // Intro: 4-8 bars
    const introBars = randInt(4, 8);
    sections.push({
      type: "intro",
      bars: introBars,
      layers: { drums: false, piano: true, bass: false, guitar: false, sax: false, brass: false, pads: true, vinyl: true },
    });

    let remaining = totalBars - introBars;
    const sectionTypes = ["A", "B", "A", "breakdown", "A", "B"];
    const barsPerSection = Math.floor(remaining / sectionTypes.length);

    sectionTypes.forEach((type, idx) => {
      const bars = idx === sectionTypes.length - 1 ? remaining : Math.min(barsPerSection, remaining);
      remaining -= bars;
      if (bars <= 0) return;

      if (type === "A") {
        sections.push({
          type: "A",
          bars,
          layers: {
            drums: true, piano: true, bass: true,
            guitar: complexity !== "low", sax: false,
            brass: false, pads: true, vinyl: true,
          },
        });
      } else if (type === "B") {
        sections.push({
          type: "B",
          bars,
          layers: {
            drums: true, piano: true, bass: true,
            guitar: true,
            sax: complexity !== "low",
            brass: complexity === "high",
            pads: true, vinyl: true,
          },
        });
      } else if (type === "breakdown") {
        sections.push({
          type: "breakdown",
          bars: Math.min(bars, 4),
          layers: {
            drums: false, piano: true, bass: false,
            guitar: false, sax: false,
            brass: false, pads: true, vinyl: true,
          },
        });
        if (bars > 4) {
          remaining += bars - 4;
        }
      }
    });

    // Outro: 4 bars
    sections.push({
      type: "outro",
      bars: 4,
      layers: { drums: false, piano: true, bass: false, guitar: false, sax: false, brass: false, pads: true, vinyl: true },
    });

    return sections;
  }

  // ----------------------------------------------------------
  // State
  // ----------------------------------------------------------
  let isPlaying = false;
  let complexity = "medium";
  let seed = 42;
  let instruments = {};
  let volumes = {
    drums: 75, piano: 70, bass: 65, guitar: 55, sax: 50, brass: 40, pads: 45,
  };
  let channelVolumes = {};
  let masterBus, masterComp, masterEQ, masterLimiter;
  let vinylPlayer, vinylGain;
  let drumPlayers = {};
  let samplesLoaded = false;
  let scheduledEvents = [];
  let analyser;
  let animFrameId;
  let startTime = 0;

  // ----------------------------------------------------------
  // DOM refs
  // ----------------------------------------------------------
  const playBtn = document.getElementById("playBtn");
  const playIcon = document.getElementById("playIcon");
  const stopIcon = document.getElementById("stopIcon");
  const playLabel = document.getElementById("playLabel");
  const darkToggle = document.getElementById("darkToggle");
  const sunIcon = document.getElementById("sunIcon");
  const moonIcon = document.getElementById("moonIcon");
  const seedInput = document.getElementById("seedInput");
  const randomSeedBtn = document.getElementById("randomSeed");
  const loadingOverlay = document.getElementById("loadingOverlay");
  const loadingText = document.getElementById("loadingText");
  const bpmDisplay = document.getElementById("bpmDisplay");
  const keyDisplay = document.getElementById("keyDisplay");
  const progressionDisplay = document.getElementById("progressionDisplay");
  const timeDisplay = document.getElementById("timeDisplay");
  const canvas = document.getElementById("visualizer");
  const ctx = canvas.getContext("2d");

  // ----------------------------------------------------------
  // Dark mode
  // ----------------------------------------------------------
  darkToggle.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "" : "dark");
    sunIcon.style.display = isDark ? "" : "none";
    moonIcon.style.display = isDark ? "none" : "";
  });

  // ----------------------------------------------------------
  // Complexity buttons
  // ----------------------------------------------------------
  document.querySelectorAll(".complexity-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".complexity-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      complexity = btn.dataset.value;
    });
  });

  // ----------------------------------------------------------
  // Seed
  // ----------------------------------------------------------
  seedInput.addEventListener("change", () => {
    seed = parseInt(seedInput.value) || 0;
  });
  randomSeedBtn.addEventListener("click", () => {
    seed = Math.floor(Math.random() * 100000);
    seedInput.value = seed;
  });

  // ----------------------------------------------------------
  // Volume sliders
  // ----------------------------------------------------------
  document.querySelectorAll(".vol-slider").forEach((slider) => {
    const valDisplay = slider.parentElement.querySelector(".vol-value");
    slider.addEventListener("input", () => {
      const inst = slider.dataset.instrument;
      const val = parseInt(slider.value);
      volumes[inst] = val;
      valDisplay.textContent = val;
      if (channelVolumes[inst]) {
        channelVolumes[inst].volume.value = val === 0 ? -Infinity : -40 + val * 0.4;
      }
      if (inst === "pads" && vinylGain) {
        vinylGain.gain.value = val / 100 * 0.15;
      }
    });
  });

  // ----------------------------------------------------------
  // Audio initialization
  // ----------------------------------------------------------
  async function initAudio() {
    loadingText.textContent = "Initializing audio engine...";

    // Master bus chain
    masterComp = new Tone.Compressor({ threshold: -18, ratio: 3, attack: 0.05, release: 0.2 });
    masterEQ = new Tone.EQ3({ low: 1, mid: 0, high: -2 });
    masterLimiter = new Tone.Limiter(-1);
    masterBus = new Tone.Channel({ volume: -3 }).chain(masterComp, masterEQ, masterLimiter, Tone.Destination);

    // Analyser for visualizer
    analyser = new Tone.Analyser("waveform", 512);
    masterBus.connect(analyser);

    // Create channels for each instrument group
    const channelNames = ["drums", "piano", "bass", "guitar", "sax", "brass", "pads"];
    channelNames.forEach((name) => {
      const vol = volumes[name];
      channelVolumes[name] = new Tone.Channel({
        volume: vol === 0 ? -Infinity : -40 + vol * 0.4,
      }).connect(masterBus);
    });

    // Load sampled instruments (only those with local sample folders)
    loadingText.textContent = "Loading instrument samples...";
    SampleLibrary.setExt(".mp3");

    try {
      const loaded = SampleLibrary.load({
        instruments: ["piano", "bass-electric", "guitar-electric"],
        baseUrl: "./samples/",
        minify: true,
      });

      instruments.piano = loaded["piano"];
      instruments.bass = loaded["bass-electric"];
      instruments.guitar = loaded["guitar-electric"];
    } catch (e) {
      console.warn("Sample instrument loading error:", e);
    }

    // Create synth-based instruments for sax, brass, and pads
    // (no local samples available for these)
    loadingText.textContent = "Creating synthesizers...";

    // Sax - warm mono synth with filter
    instruments.sax = new Tone.MonoSynth({
      oscillator: { type: "sawtooth" },
      filter: { Q: 2, type: "lowpass", rolloff: -24 },
      envelope: { attack: 0.08, decay: 0.3, sustain: 0.6, release: 0.8 },
      filterEnvelope: { attack: 0.06, decay: 0.2, sustain: 0.4, release: 0.5, baseFrequency: 300, octaves: 2.5 },
    }).connect(channelVolumes.sax);

    // Brass - warm pad-like synth
    instruments.brass = new Tone.MonoSynth({
      oscillator: { type: "square" },
      filter: { Q: 1, type: "lowpass", rolloff: -12 },
      envelope: { attack: 0.15, decay: 0.4, sustain: 0.5, release: 1.0 },
      filterEnvelope: { attack: 0.1, decay: 0.3, sustain: 0.3, release: 0.8, baseFrequency: 200, octaves: 2 },
    }).connect(channelVolumes.brass);

    // Pads - polyphonic warm synth
    instruments.pads = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "sine" },
      envelope: { attack: 1.5, decay: 0.5, sustain: 0.8, release: 3 },
      volume: -8,
    }).connect(channelVolumes.pads);

    // Connect sample-based instruments and add effects
    loadingText.textContent = "Setting up effects...";
    try {
      if (instruments.piano) {
        instruments.piano.connect(channelVolumes.piano);
        const pianoReverb = new Tone.Reverb({ decay: 3, wet: 0.35 });
        await pianoReverb.generate();
        const pianoChorus = new Tone.Chorus({ frequency: 0.3, depth: 0.3, wet: 0.15 }).start();
        channelVolumes.piano.chain(pianoReverb);
        channelVolumes.piano.chain(pianoChorus);
      }

      if (instruments.bass) {
        instruments.bass.connect(channelVolumes.bass);
      }

      if (instruments.guitar) {
        instruments.guitar.connect(channelVolumes.guitar);
        const guitarReverb = new Tone.Reverb({ decay: 2.5, wet: 0.3 });
        await guitarReverb.generate();
        const guitarDelay = new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.2, wet: 0.2 });
        channelVolumes.guitar.chain(guitarReverb);
        channelVolumes.guitar.chain(guitarDelay);
      }

      // Sax effects
      const saxReverb = new Tone.Reverb({ decay: 2, wet: 0.3 });
      await saxReverb.generate();
      channelVolumes.sax.chain(saxReverb);

      // Brass effects
      const brassReverb = new Tone.Reverb({ decay: 2.5, wet: 0.35 });
      await brassReverb.generate();
      channelVolumes.brass.chain(brassReverb);

      // Pad effects
      const padReverb = new Tone.Reverb({ decay: 5, wet: 0.6 });
      await padReverb.generate();
      const padFilter = new Tone.Filter({ frequency: 2000, type: "lowpass" });
      channelVolumes.pads.chain(padFilter, padReverb);
    } catch (e) {
      console.warn("Effects setup error:", e);
    }

    // Drums - loaded as individual players
    loadingText.textContent = "Loading drums...";
    try {
      drumPlayers.kick = new Tone.Player("./samples/drums/kk.mp3").connect(channelVolumes.drums);
      drumPlayers.snare = new Tone.Player("./samples/drums/sn.mp3").connect(channelVolumes.drums);
      drumPlayers.hihat = new Tone.Player("./samples/drums/hh.mp3").connect(channelVolumes.drums);

      // Drum FX
      const drumReverb = new Tone.Reverb({ decay: 1.5, wet: 0.2 });
      await drumReverb.generate();
      const drumDelay = new Tone.FeedbackDelay({ delayTime: "8n", feedback: 0.1, wet: 0.08 });
      channelVolumes.drums.chain(drumReverb);
      channelVolumes.drums.chain(drumDelay);
    } catch (e) {
      console.warn("Drums loading error:", e);
    }

    // Vinyl crackle / ambient
    loadingText.textContent = "Loading ambience...";
    try {
      vinylPlayer = new Tone.Player({
        url: "./samples/fx/vinyl.mp3",
        loop: true,
      }).connect(channelVolumes.pads);
      vinylGain = new Tone.Gain(0.15);
      vinylPlayer.disconnect();
      vinylPlayer.connect(vinylGain);
      vinylGain.connect(channelVolumes.pads);
    } catch (e) {
      console.warn("Vinyl loading error:", e);
    }

    // Wait for all buffers to load
    loadingText.textContent = "Finalizing...";
    await Tone.loaded();

    samplesLoaded = true;
    loadingOverlay.classList.add("hidden");
    playBtn.disabled = false;
    loadingText.textContent = "Ready!";
  }

  // ----------------------------------------------------------
  // Schedule a full song
  // ----------------------------------------------------------
  function scheduleSong() {
    // Clear any previous scheduled events
    scheduledEvents.forEach((id) => Tone.Transport.clear(id));
    scheduledEvents = [];

    rng = mulberry32(seed);
    const bpm = randInt(72, 88);
    Tone.Transport.bpm.value = bpm;
    Tone.Transport.swing = 0.15 + rng() * 0.1;
    Tone.Transport.swingSubdivision = "16n";

    // Pick a key
    const keys = ["C", "D", "E", "F", "G", "A", "B"];
    const rootKey = pick(keys);
    const rootOctave = 3;
    const rootNote = rootKey + rootOctave;

    // Pick progression category and specific progression
    const categories = Object.keys(PROGRESSIONS);
    const category = pick(categories);
    const progression = pick(PROGRESSIONS[category]);
    const chordNotes = getProgressionNotes(progression, rootNote);

    // Display info
    bpmDisplay.textContent = bpm + " BPM";
    keyDisplay.textContent = rootKey + " " + (category === "modal" ? "modal" : "maj/min");
    progressionDisplay.textContent = progression.map(([d]) => d).join(" - ");

    // Generate patterns
    const drumPattern = generateDrumPattern(complexity);
    const bassPattern = generateBassPattern(chordNotes, complexity);
    const structure = generateSongStructure(complexity);
    const melodyPhrases = generateMelody(chordNotes, structure.reduce((s, sec) => s + sec.bars, 0) / 4, complexity);

    // Schedule everything
    let currentBar = 0;
    let melodyIdx = 0;

    structure.forEach((section) => {
      for (let bar = 0; bar < section.bars; bar++) {
        const barTime = `${currentBar}:0:0`;
        const chordIdx = bar % 4;
        const chord = chordNotes[chordIdx];

        // Drums
        if (section.layers.drums) {
          for (let step = 0; step < 16; step++) {
            const stepTime = `${currentBar}:${Math.floor(step / 4)}:${step % 4}`;
            const humanize = (rng() - 0.5) * 0.02; // subtle timing variation

            if (drumPattern.kick[step]) {
              const id = Tone.Transport.schedule((time) => {
                if (drumPlayers.kick && drumPlayers.kick.loaded) {
                  drumPlayers.kick.volume.value = -8 + rng() * 2;
                  drumPlayers.kick.start(time + humanize);
                }
              }, stepTime);
              scheduledEvents.push(id);
            }

            if (drumPattern.snare[step]) {
              const id = Tone.Transport.schedule((time) => {
                if (drumPlayers.snare && drumPlayers.snare.loaded) {
                  drumPlayers.snare.volume.value = -10 + rng() * 3;
                  drumPlayers.snare.start(time + humanize);
                }
              }, stepTime);
              scheduledEvents.push(id);
            }

            if (drumPattern.hihat[step] > 0) {
              const vel = drumPattern.hihat[step];
              const id = Tone.Transport.schedule((time) => {
                if (drumPlayers.hihat && drumPlayers.hihat.loaded) {
                  drumPlayers.hihat.volume.value = -18 + vel * 8;
                  drumPlayers.hihat.start(time + humanize);
                }
              }, stepTime);
              scheduledEvents.push(id);
            }

            if (drumPattern.ghost[step] > 0) {
              const vel = drumPattern.ghost[step];
              const id = Tone.Transport.schedule((time) => {
                if (drumPlayers.snare && drumPlayers.snare.loaded) {
                  drumPlayers.snare.volume.value = -22 + vel * 6;
                  drumPlayers.snare.start(time + humanize);
                }
              }, stepTime);
              scheduledEvents.push(id);
            }
          }
        }

        // Piano chords
        if (section.layers.piano && instruments.piano) {
          const pianoVoicing = chord.map((n) => {
            // Spread voicing across octaves for warmth
            let note = n;
            while (note < 48) note += 12;
            while (note > 72) note -= 12;
            return midiToNote(note);
          });

          // Strum-like timing for chord
          const strumDelay = 0.015;
          pianoVoicing.forEach((note, i) => {
            const vel = 0.3 + rng() * 0.2;
            const id = Tone.Transport.schedule((time) => {
              try {
                instruments.piano.triggerAttackRelease(note, "2n", time + i * strumDelay, vel);
              } catch (e) { /* note out of range */ }
            }, `${currentBar}:0:0`);
            scheduledEvents.push(id);

            // Sometimes add an off-beat chord hit
            if (rng() < 0.3 && complexity !== "low") {
              const id2 = Tone.Transport.schedule((time) => {
                try {
                  instruments.piano.triggerAttackRelease(note, "8n", time + i * strumDelay, vel * 0.6);
                } catch (e) { /* note out of range */ }
              }, `${currentBar}:2:0`);
              scheduledEvents.push(id2);
            }
          });
        }

        // Bass
        if (section.layers.bass && instruments.bass) {
          const bassSteps = bassPattern[chordIdx % bassPattern.length];
          bassSteps.forEach(({ step, note, dur, vel }) => {
            let bassNote = note;
            while (bassNote < 28) bassNote += 12;
            while (bassNote > 52) bassNote -= 12;
            const noteName = midiToNote(bassNote);
            const stepTime = `${currentBar}:${Math.floor(step / 4)}:${step % 4}`;

            const id = Tone.Transport.schedule((time) => {
              try {
                instruments.bass.triggerAttackRelease(noteName, dur, time, vel);
              } catch (e) { /* note out of range */ }
            }, stepTime);
            scheduledEvents.push(id);
          });
        }

        // Guitar
        if (section.layers.guitar && instruments.guitar) {
          // Arpeggiated chord tones
          const guitarNotes = chord.slice(0, 3).map((n) => {
            let note = n;
            while (note < 48) note += 12;
            while (note > 72) note -= 12;
            return note;
          });

          const arpSteps = complexity === "high" ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 4, 8, 12];
          arpSteps.forEach((step, i) => {
            if (rng() < 0.2) return; // occasional skip
            const note = midiToNote(guitarNotes[i % guitarNotes.length]);
            const stepTime = `${currentBar}:${Math.floor(step / 4)}:${step % 4}`;
            const vel = 0.2 + rng() * 0.15;

            const id = Tone.Transport.schedule((time) => {
              try {
                instruments.guitar.triggerAttackRelease(note, "8n", time, vel);
              } catch (e) { /* note out of range */ }
            }, stepTime);
            scheduledEvents.push(id);
          });
        }

        // Melody (sax or guitar depending on section)
        if (melodyIdx < melodyPhrases.length) {
          const phrase = melodyPhrases[melodyIdx];
          const melodyInst = section.layers.sax && instruments.sax ? instruments.sax : (section.layers.guitar && instruments.guitar ? instruments.guitar : null);

          if (melodyInst && (section.layers.sax || section.type === "B")) {
            const notesPerBar = phrase.notes.length;
            const stepSize = Math.floor(16 / notesPerBar);

            phrase.notes.forEach((midiNote, i) => {
              if (midiNote === null) return;
              const note = midiToNote(midiNote);
              const step = i * stepSize;
              const stepTime = `${currentBar}:${Math.floor(step / 4)}:${step % 4}`;
              const vel = 0.25 + rng() * 0.2;
              const humanize = (rng() - 0.5) * 0.03;

              const id = Tone.Transport.schedule((time) => {
                try {
                  melodyInst.triggerAttackRelease(note, "4n", time + humanize, vel);
                } catch (e) { /* note out of range */ }
              }, stepTime);
              scheduledEvents.push(id);
            });
          }
          melodyIdx++;
        }

        // Brass accents
        if (section.layers.brass && instruments.brass && rng() < 0.3) {
          const brassNote = midiToNote(chord[0] + 12);
          const id = Tone.Transport.schedule((time) => {
            try {
              instruments.brass.triggerAttackRelease(brassNote, "2n", time, 0.15 + rng() * 0.1);
            } catch (e) { /* note out of range */ }
          }, `${currentBar}:0:0`);
          scheduledEvents.push(id);
        }

        // Pads
        if (section.layers.pads && instruments.pads) {
          if (bar % 4 === 0) {
            // Sustain pad chord every 4 bars
            const padNotes = chord.slice(0, 3).map((n) => {
              let note = n;
              while (note < 48) note += 12;
              while (note > 60) note -= 12;
              return midiToNote(note);
            });
            padNotes.forEach((note) => {
              const id = Tone.Transport.schedule((time) => {
                try {
                  instruments.pads.triggerAttackRelease(note, "1m", time, 0.15);
                } catch (e) { /* note out of range */ }
              }, `${currentBar}:0:0`);
              scheduledEvents.push(id);
            });
          }
        }

        currentBar++;
      }
    });

    // Schedule stop at end
    const totalBars = structure.reduce((s, sec) => s + sec.bars, 0);
    const stopId = Tone.Transport.schedule(() => {
      stopPlayback();
    }, `${totalBars}:0:0`);
    scheduledEvents.push(stopId);
  }

  // ----------------------------------------------------------
  // Playback controls
  // ----------------------------------------------------------
  function startPlayback() {
    if (!samplesLoaded) return;

    scheduleSong();

    // Start vinyl crackle
    if (vinylPlayer && vinylPlayer.loaded) {
      vinylPlayer.start();
    }

    Tone.Transport.start();
    startTime = Tone.now();
    isPlaying = true;
    updatePlayButton();
    startVisualizer();
    startTimeDisplay();
  }

  function stopPlayback() {
    Tone.Transport.stop();
    Tone.Transport.cancel();
    scheduledEvents = [];

    if (vinylPlayer) {
      try { vinylPlayer.stop(); } catch (e) { /* already stopped */ }
    }

    isPlaying = false;
    updatePlayButton();
    stopVisualizer();
    timeDisplay.textContent = "0:00";
  }

  function updatePlayButton() {
    if (isPlaying) {
      playBtn.classList.add("playing");
      playIcon.style.display = "none";
      stopIcon.style.display = "";
      playLabel.textContent = "Stop";
    } else {
      playBtn.classList.remove("playing");
      playIcon.style.display = "";
      stopIcon.style.display = "none";
      playLabel.textContent = "Play";
    }
  }

  playBtn.addEventListener("click", async () => {
    await Tone.start(); // Resume audio context on user gesture
    if (isPlaying) {
      stopPlayback();
    } else {
      startPlayback();
    }
  });

  // ----------------------------------------------------------
  // Time display
  // ----------------------------------------------------------
  let timeInterval;

  function startTimeDisplay() {
    clearInterval(timeInterval);
    timeInterval = setInterval(() => {
      if (!isPlaying) return;
      const elapsed = Tone.now() - startTime;
      const mins = Math.floor(elapsed / 60);
      const secs = Math.floor(elapsed % 60);
      timeDisplay.textContent = `${mins}:${secs.toString().padStart(2, "0")}`;
    }, 250);
  }

  // ----------------------------------------------------------
  // Visualizer
  // ----------------------------------------------------------
  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width - 32;
    canvas.height = 100;
  }

  function drawVisualizer() {
    if (!analyser) return;

    const values = analyser.getValue();
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);

    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const strokeColor = isDark ? "rgba(196, 169, 125, 0.6)" : "rgba(124, 111, 91, 0.5)";
    const fillColor = isDark ? "rgba(196, 169, 125, 0.08)" : "rgba(124, 111, 91, 0.06)";

    ctx.beginPath();
    ctx.moveTo(0, h / 2);

    for (let i = 0; i < values.length; i++) {
      const x = (i / values.length) * w;
      const y = (values[i] + 1) / 2 * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Fill area
    ctx.lineTo(w, h / 2);
    ctx.lineTo(0, h / 2);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();

    animFrameId = requestAnimationFrame(drawVisualizer);
  }

  function startVisualizer() {
    resizeCanvas();
    drawVisualizer();
  }

  function stopVisualizer() {
    cancelAnimationFrame(animFrameId);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  window.addEventListener("resize", () => {
    if (isPlaying) resizeCanvas();
  });

  // ----------------------------------------------------------
  // Init
  // ----------------------------------------------------------
  resizeCanvas();
  initAudio().catch((err) => {
    console.error("Audio init failed:", err);
    loadingText.textContent = "Error loading samples. Please refresh.";
  });
})();
