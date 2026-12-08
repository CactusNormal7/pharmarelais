<script setup lang="ts">
import jsQR from 'jsqr';
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { QR_NOT_A_CODE_MESSAGE, cameraErrorMessage, codeFromQrText } from '../qrCode';

// Les images restent dans le navigateur : elles sont décodées ici et jamais envoyées.
// On analyse une image réduite toutes les SCAN_INTERVAL_MS pour ne pas saturer le poste.
const SCAN_INTERVAL_MS = 200;
const MAX_SCAN_WIDTH = 640;

const emit = defineEmits<{ code: [code: string]; close: [] }>();

const video = ref<HTMLVideoElement | null>(null);
const message = ref<string | null>(null);
const isStarting = ref(true);

let stream: MediaStream | null = null;
let frameRequest = 0;
let lastScanAt = 0;
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d', { willReadFrequently: true });

function stopCamera(): void {
  cancelAnimationFrame(frameRequest);
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
}

function readFrame(element: HTMLVideoElement): string | null {
  if (context === null || element.videoWidth === 0) {
    return null;
  }
  const scale = Math.min(1, MAX_SCAN_WIDTH / element.videoWidth);
  canvas.width = Math.round(element.videoWidth * scale);
  canvas.height = Math.round(element.videoHeight * scale);
  context.drawImage(element, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
}

function scan(now: number): void {
  frameRequest = requestAnimationFrame(scan);
  if (video.value === null || now - lastScanAt < SCAN_INTERVAL_MS) {
    return;
  }
  lastScanAt = now;
  const text = readFrame(video.value);
  if (text === null) {
    return;
  }
  const code = codeFromQrText(text);
  if (code === null) {
    message.value = QR_NOT_A_CODE_MESSAGE;
    return;
  }
  stopCamera();
  emit('code', code);
}

onMounted(async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    if (video.value === null) {
      stopCamera();
      return;
    }
    video.value.srcObject = stream;
    await video.value.play();
    frameRequest = requestAnimationFrame(scan);
  } catch (error) {
    stopCamera();
    message.value = cameraErrorMessage(error);
  } finally {
    isStarting.value = false;
  }
});

onBeforeUnmount(stopCamera);

function close(): void {
  stopCamera();
  emit('close');
}
</script>

<template>
  <div class="scanner" role="group" aria-labelledby="scanner-title">
    <p id="scanner-title" class="scanner-title">Présentez le QR code de la patiente devant la caméra</p>
    <video ref="video" class="preview" muted playsinline aria-hidden="true"></video>
    <p v-if="isStarting" class="help">Ouverture de la caméra…</p>
    <p v-if="message" class="error-text" aria-live="polite">{{ message }}</p>
    <button type="button" class="secondary" @click="close">Fermer la caméra</button>
  </div>
</template>

<style scoped>
.scanner {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.scanner-title {
  margin: 0;
  font-weight: 600;
}

.preview {
  width: 100%;
  max-height: 320px;
  border-radius: 6px;
  background: #000;
  object-fit: cover;
}

.help,
.error-text {
  margin: 0;
}

.help {
  color: var(--muted);
  font-size: 14px;
}

.secondary {
  align-self: flex-start;
}
</style>
