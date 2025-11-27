// Global State
let audioContext;
let analyser;
let microphoneStream;
let audioBuffer; // To store the recorded audio
let isRecording = false;
let animationId;
let currentVisualizerColor = '#00c3ff'; // Default Cyan/Blue

// DOM Elements
const screens = document.querySelectorAll('.screen');
const canvas = document.getElementById('audio-visualizer');
const canvasCtx = canvas.getContext('2d');
const statusMsg = document.getElementById('status-message');

// Navigation
function scrollToSection(id) {
    const target = document.getElementById(id);
    screens.forEach(s => s.classList.remove('active'));
    target.classList.add('active');

    // Resume AudioContext if needed (browsers suspend it until user interaction)
    if (audioContext && audioContext.state === 'suspended') {
        audioContext.resume();
    }
}

// Audio Initialization
async function initAudio() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 2048;
    }
}

// Recording Logic
document.getElementById('btn-record').addEventListener('click', async () => {
    await initAudio();
    if (audioContext.state === 'suspended') await audioContext.resume();

    try {
        microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const source = audioContext.createMediaStreamSource(microphoneStream);
        source.connect(analyser);

        // Reset color for recording
        currentVisualizerColor = '#00c3ff';

        startRecording(microphoneStream);

        isRecording = true;
        document.getElementById('btn-record').disabled = true;
        document.getElementById('btn-stop').disabled = false;
        document.getElementById('playback-controls').classList.add('hidden');
        document.getElementById('btn-cancel-noise').classList.add('hidden');
        statusMsg.innerText = "녹음 중... 파형을 보세요!";

        visualize();
    } catch (err) {
        console.error(err);
        statusMsg.innerText = "마이크 권한이 필요합니다. (HTTPS 또는 로컬호스트 환경)";
    }
});

let mediaRecorder;
let chunks = [];

function startRecording(stream) {
    chunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = e => chunks.push(e.data);
    mediaRecorder.onstop = async () => {
        const blob = new Blob(chunks, { type: 'audio/ogg; codecs=opus' });
        const arrayBuffer = await blob.arrayBuffer();
        audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

        statusMsg.innerText = "녹음 완료! 이제 노이즈 캔슬링을 실험해보세요.";
        document.getElementById('playback-controls').classList.remove('hidden');
        document.getElementById('btn-cancel-noise').classList.remove('hidden');
    };
    mediaRecorder.start();
}

document.getElementById('btn-stop').addEventListener('click', () => {
    if (!isRecording) return;
    isRecording = false;
    mediaRecorder.stop();
    microphoneStream.getTracks().forEach(track => track.stop());

    document.getElementById('btn-record').disabled = false;
    document.getElementById('btn-stop').disabled = true;
    // Keep visualizing? No, stop it to save resources or clear it.
    // But we want to keep the canvas ready.
});

// Visualization
function visualize() {
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
        animationId = requestAnimationFrame(draw);
        analyser.getByteTimeDomainData(dataArray);

        canvasCtx.fillStyle = '#ffffff'; // White background for the canvas
        canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

        canvasCtx.lineWidth = 3;
        canvasCtx.strokeStyle = currentVisualizerColor;
        canvasCtx.beginPath();

        const sliceWidth = canvas.width * 1.0 / bufferLength;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
            const v = dataArray[i] / 128.0;
            const y = v * canvas.height / 2;

            if (i === 0) {
                canvasCtx.moveTo(x, y);
            } else {
                canvasCtx.lineTo(x, y);
            }

            x += sliceWidth;
        }

        canvasCtx.lineTo(canvas.width, canvas.height / 2);
        canvasCtx.stroke();
    };

    // Cancel previous animation frame to avoid stacking
    if (animationId) cancelAnimationFrame(animationId);
    draw();
}

// Playback & Noise Cancelling Logic
function playSound(buffer, inverted = false, isCancelling = false) {
    const source = audioContext.createBufferSource();

    if (inverted) {
        // Create a new buffer for the inverted sound
        const invertedBuffer = audioContext.createBuffer(
            buffer.numberOfChannels,
            buffer.length,
            buffer.sampleRate
        );

        for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
            const inputData = buffer.getChannelData(channel);
            const outputData = invertedBuffer.getChannelData(channel);
            for (let i = 0; i < buffer.length; i++) {
                outputData[i] = -inputData[i]; // Invert phase
            }
        }
        source.buffer = invertedBuffer;
        if (!isCancelling) currentVisualizerColor = '#ff0055'; // Red for inverted
    } else {
        source.buffer = buffer;
        if (!isCancelling) currentVisualizerColor = '#00c3ff'; // Blue for original
    }

    source.connect(analyser); // Connect to visualizer
    source.connect(audioContext.destination); // Connect to speakers
    source.start();
}

document.getElementById('btn-play-original').addEventListener('click', () => {
    if (audioBuffer) {
        statusMsg.innerText = "원본 소리 재생 중 (파란색)";
        playSound(audioBuffer, false);
        visualize();
    }
});

document.getElementById('btn-play-inverted').addEventListener('click', () => {
    if (audioBuffer) {
        statusMsg.innerText = "반대 파동 재생 중 (빨간색)";
        playSound(audioBuffer, true);
        visualize();
    }
});

document.getElementById('btn-cancel-noise').addEventListener('click', () => {
    if (!audioBuffer) return;

    statusMsg.innerText = "노이즈 캔슬링 실행! (소리가 줄어듭니다)";
    currentVisualizerColor = '#6200ea'; // Purple for cancellation

    // Play both simultaneously
    playSound(audioBuffer, false, true);
    playSound(audioBuffer, true, true);

    visualize();

    // Visual feedback
    const btn = document.getElementById('btn-cancel-noise');
    btn.classList.add('active');
    setTimeout(() => btn.classList.remove('active'), audioBuffer.duration * 1000);
});

// Resize canvas
function resizeCanvas() {
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// --- Interactive Wave Diagram Logic ---
const waveCanvas = document.getElementById('wave-explanation-canvas');
if (waveCanvas) {
    const ctx = waveCanvas.getContext('2d');
    const explanationText = document.getElementById('wave-explanation-text');

    // Scale for high DPI
    const dpr = window.devicePixelRatio || 1;
    const rect = waveCanvas.getBoundingClientRect();
    waveCanvas.width = rect.width * dpr;
    waveCanvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    // Wave parameters
    const width = rect.width;
    const height = rect.height;
    const centerY = height / 2;
    const amplitude = 60;
    const wavelength = 200;

    // Clickable zones
    const zones = [
        { name: '마루 (Crest)', x: 150, y: centerY - amplitude - 20, r: 30, text: "파동의 가장 높은 부분입니다." },
        { name: '골 (Trough)', x: 250, y: centerY + amplitude + 20, r: 30, text: "파동의 가장 낮은 부분입니다." },
        { name: '파장 (Wavelength)', x: 200, y: centerY - amplitude - 50, r: 40, text: "한 파동의 길이입니다. (마루에서 마루까지)" },
        { name: '진폭 (Amplitude)', x: 350, y: centerY, r: 40, text: "진동의 중심에서 최대 변위까지의 거리입니다. (소리의 크기)" }
    ];

    function drawInteractiveWave() {
        ctx.clearRect(0, 0, width, height);

        // Draw Axis
        ctx.beginPath();
        ctx.strokeStyle = '#ccc';
        ctx.moveTo(20, centerY);
        ctx.lineTo(width - 20, centerY); // X-axis
        ctx.moveTo(50, 20);
        ctx.lineTo(50, height - 20); // Y-axis
        ctx.stroke();

        // Draw Sine Wave
        ctx.beginPath();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#00c3ff';
        ctx.moveTo(50, centerY);

        for (let x = 50; x < width - 20; x++) {
            const y = centerY - Math.sin((x - 50) * 2 * Math.PI / wavelength) * amplitude;
            ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Draw Labels/Indicators
        ctx.font = 'bold 14px "Noto Sans KR"';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 1. Crest (마루)
        const crestX = 50 + wavelength / 4; // 90 degrees
        const crestY = centerY - amplitude;
        drawLabel(crestX, crestY - 15, '마루', '#ff0055');

        // 2. Trough (골)
        const troughX = 50 + wavelength * 0.75; // 270 degrees
        const troughY = centerY + amplitude;
        drawLabel(troughX, troughY + 15, '골', '#ff0055');

        // 3. Wavelength (파장)
        const wStart = 50 + wavelength / 4;
        const wEnd = wStart + wavelength;
        const wY = centerY - amplitude - 30;
        ctx.beginPath();
        ctx.strokeStyle = '#6200ea';
        ctx.moveTo(wStart, wY);
        ctx.lineTo(wEnd, wY);
        ctx.stroke();
        // Arrows
        ctx.fillStyle = '#6200ea';
        ctx.fillText('파장', (wStart + wEnd) / 2, wY - 10);

        // 4. Amplitude (진폭)
        const ampX = 50 + wavelength * 1.25; // Next crest
        ctx.beginPath();
        ctx.strokeStyle = '#6200ea';
        ctx.moveTo(ampX, centerY);
        ctx.lineTo(ampX, centerY - amplitude);
        ctx.stroke();
        ctx.fillText('진폭', ampX + 30, centerY - amplitude / 2);
    }

    function drawLabel(x, y, text, color) {
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
        // Draw a small dot
        ctx.beginPath();
        ctx.arc(x, y + (text === '골' ? -15 : 15), 4, 0, Math.PI * 2);
        ctx.fill();
    }

    drawInteractiveWave();

    // Click Handler
    waveCanvas.addEventListener('click', (e) => {
        const rect = waveCanvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) * (width / rect.width);
        const y = (e.clientY - rect.top) * (height / rect.height);

        // Simple hit detection logic based on regions
        // Crest: near first peak
        if (Math.abs(x - (50 + wavelength / 4)) < 40 && y < centerY) {
            updateExplanation("마루 (Crest)", "파동의 가장 높은 부분입니다.");
        }
        // Trough: near first trough
        else if (Math.abs(x - (50 + wavelength * 0.75)) < 40 && y > centerY) {
            updateExplanation("골 (Trough)", "파동의 가장 낮은 부분입니다.");
        }
        // Wavelength: top area
        else if (y < centerY - amplitude - 10) {
            updateExplanation("파장 (Wavelength)", "한 파동의 길이입니다. 마루에서 마루까지의 거리와 같습니다.");
        }
        // Amplitude: right side vertical
        else if (x > 50 + wavelength && x < 50 + wavelength * 1.5) {
            updateExplanation("진폭 (Amplitude)", "진동의 중심에서 최대 변위까지의 거리입니다. 소리의 크기를 결정합니다.");
        }
        else {
            explanationText.innerText = "그래프의 글씨(마루, 골, 파장, 진폭)를 클릭해보세요!";
            explanationText.classList.remove('active');
        }
    });

    function updateExplanation(title, text) {
        explanationText.innerHTML = `<span style="color:var(--primary-color)">${title}</span>: ${text}`;
        explanationText.classList.add('active');
    }
}
