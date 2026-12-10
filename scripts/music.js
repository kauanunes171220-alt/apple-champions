(() => {
    const tracks = {
        lobby: {
            bpm: 96,
            volume: 1.55,
            game: false,
            bars: [
                { root: 36, chord: [60, 64, 67], melody: [72, 76, 79, 76] },
                { root: 43, chord: [62, 67, 71], melody: [74, 79, 83, 79] },
                { root: 45, chord: [60, 64, 69], melody: [72, 76, 81, 76] },
                { root: 41, chord: [60, 65, 69], melody: [69, 72, 77, 72] },
                { root: 36, chord: [60, 64, 67], melody: [72, 76, 79, 76] },
                { root: 43, chord: [62, 67, 71], melody: [74, 79, 83, 79] },
                { root: 41, chord: [60, 65, 69], melody: [69, 74, 77, 74] },
                { root: 43, chord: [59, 62, 67], melody: [71, 74, 79, 74] }
            ]
        },
        ingame: {
            bpm: 112,
            volume: 1.5,
            game: true,
            bars: [
                { root: 33, chord: [57, 60, 64], melody: [81, 79, 76, 79] },
                { root: 29, chord: [57, 60, 65], melody: [77, 81, 84, 81] },
                { root: 36, chord: [55, 60, 64], melody: [79, 76, 72, 76] },
                { root: 31, chord: [55, 59, 62], melody: [79, 83, 86, 83] },
                { root: 33, chord: [57, 60, 64], melody: [81, 84, 88, 84] },
                { root: 29, chord: [57, 60, 65], melody: [81, 77, 72, 77] },
                { root: 38, chord: [57, 62, 65], melody: [77, 81, 86, 81] },
                { root: 31, chord: [55, 59, 62], melody: [79, 83, 86, 83] }
            ]
        }
    };

    function frequencyForNote(note) {
        return 440 * Math.pow(2, (note - 69) / 12);
    }

    function scheduleNote(context, destination, note, start, duration, volume, type, pan) {
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequencyForNote(note), start);
        envelope.gain.setValueAtTime(0.0001, start);
        envelope.gain.linearRampToValueAtTime(volume, start + 0.012);
        envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        oscillator.connect(envelope);

        if (context.createStereoPanner) {
            const panner = context.createStereoPanner();
            panner.pan.value = pan;
            envelope.connect(panner);
            panner.connect(destination);
        } else {
            envelope.connect(destination);
        }

        oscillator.start(start);
        oscillator.stop(start + duration + 0.025);
    }

    function scheduleKick(context, destination, start) {
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(82, start);
        oscillator.frequency.exponentialRampToValueAtTime(46, start + 0.13);
        envelope.gain.setValueAtTime(0.0001, start);
        envelope.gain.linearRampToValueAtTime(0.045, start + 0.008);
        envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.17);
        oscillator.connect(envelope);
        envelope.connect(destination);
        oscillator.start(start);
        oscillator.stop(start + 0.19);
    }

    window.createLoopingMusic = function (context, trackName) {
        const track = tracks[trackName];
        if (!context || !track) return null;

        const output = context.createGain();
        output.gain.value = 0;
        output.connect(context.destination);

        const beatDuration = 60 / track.bpm;
        const stepDuration = beatDuration / 2;
        const stepCount = track.bars.length * 8;
        const arpeggioPattern = track.game ? [0, 2, 1, 2, 0, 1, 2, 1] : [0, 2, 1, 2, 0, 2, 1, 2];
        let isPlaying = false;
        let isMuted = false;
        let nextStep = 0;
        let nextStepTime = 0;
        let schedulerTimer = 0;

        function scheduleStep(step, start) {
            const bar = track.bars[Math.floor(step / 8)];
            const beat = step % 8;

            if (beat === 0) {
                bar.chord.forEach((note, index) => {
                    scheduleNote(context, output, note, start, beatDuration * 3.7, 0.023, 'sine', (index - 1) * 0.15);
                });
            }

            const arpeggioNote = bar.chord[arpeggioPattern[beat]];
            scheduleNote(context, output, arpeggioNote, start, beatDuration * 0.34, track.game ? 0.12 : 0.11, 'triangle', beat % 2 ? 0.22 : -0.22);

            if (beat % 2 === 0) {
                const melody = bar.melody[beat / 2];
                if (melody) {
                    scheduleNote(context, output, melody, start, beatDuration * 0.48, track.game ? 0.065 : 0.068, 'sine', 0.08);
                }
            }

            if (beat === 0 || beat === 4) {
                scheduleNote(context, output, bar.root, start, beatDuration * 1.65, 0.085, 'sine', 0);
                if (track.game) scheduleKick(context, output, start);
            }
        }

        function scheduleAhead() {
            if (!isPlaying) return;
            const horizon = context.currentTime + 0.16;
            while (nextStepTime < horizon) {
                scheduleStep(nextStep, nextStepTime);
                nextStep = (nextStep + 1) % stepCount;
                nextStepTime += stepDuration;
            }
            schedulerTimer = window.setTimeout(scheduleAhead, 25);
        }

        return {
            play() {
                if (isPlaying) return;
                isPlaying = true;
                output.gain.cancelScheduledValues(context.currentTime);
                output.gain.setTargetAtTime(isMuted ? 0 : track.volume, context.currentTime, 0.18);
                nextStepTime = context.currentTime + 0.06;
                scheduleAhead();
            },
            stop() {
                isPlaying = false;
                window.clearTimeout(schedulerTimer);
                output.gain.cancelScheduledValues(context.currentTime);
                output.gain.setTargetAtTime(0, context.currentTime, 0.1);
            },
            setMuted(muted) {
                isMuted = muted;
                output.gain.cancelScheduledValues(context.currentTime);
                output.gain.setTargetAtTime(isPlaying && !isMuted ? track.volume : 0, context.currentTime, 0.035);
            }
        };
    };
})();
