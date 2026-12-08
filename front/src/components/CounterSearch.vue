<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from 'vue';
import { ApiProblemError, UNAVAILABLE_MESSAGE, searchPrescription } from '../api';
import { formatCode, isCompleteCode, normalizeCode } from '../code';
import { DEFAULT_RETRY_SECONDS, createCountdown } from '../countdown';
import { describeFailure, type DispenseFailure } from '../dispense';
import { PRESCRIPTION_PATH } from '../navigation';
import { isCameraSupported } from '../qrCode';
import { usePrescriptionStore } from '../stores/prescription';

// Le décodeur de QR code n'est téléchargé qu'à l'ouverture de la caméra.
const QrCameraScanner = defineAsyncComponent(() => import('./QrCameraScanner.vue'));

const UNAUTHORIZED_STATUS = 401;
const TOO_MANY_REQUESTS_STATUS = 429;

const props = defineProps<{ initialMessage?: string | null }>();
const emit = defineEmits<{ opened: [] }>();

function messageOnly(message: string): DispenseFailure {
  return { message, detail: null, badge: null, hidesAction: false };
}

const store = usePrescriptionStore();
const codeInput = ref<HTMLInputElement | null>(null);
const code = ref('');
const failure = ref<DispenseFailure | null>(props.initialMessage ? messageOnly(props.initialMessage) : null);
const retrySecondsLeft = ref(0);
const isSearching = ref(false);
const isCameraOpen = ref(false);
const canUseCamera = isCameraSupported();

const countdown = createCountdown((secondsLeft) => {
  retrySecondsLeft.value = secondsLeft;
});

const isRetryBlocked = computed(() => retrySecondsLeft.value > 0);
const canSearch = computed(() => isCompleteCode(code.value) && !isRetryBlocked.value && !isSearching.value);

onBeforeUnmount(() => countdown.stop());

// La valeur gardée est le code nettoyé ; le champ affiche ce code groupé par 4. On réécrit le champ
// à chaque frappe, sinon un caractère refusé (O, 1, tiret…) resterait visible.
function updateCode(event: Event): void {
  const input = event.target as HTMLInputElement;
  code.value = normalizeCode(input.value);
  input.value = formatCode(code.value);
}

function focusCodeInput(): void {
  codeInput.value?.focus();
}

// Le code lu par la caméra suit le même chemin qu'un code tapé : même champ, même recherche.
function useScannedCode(scannedCode: string): void {
  isCameraOpen.value = false;
  code.value = scannedCode;
  void search();
}

function closeCamera(): void {
  isCameraOpen.value = false;
  focusCodeInput();
}

// Une ordonnance annulée peut déjà être refusée ici (410 sur la recherche) : on montre alors
// aussi le detail et le badge, comme à l'écran 4, pour que la consigne au pharmacien ne se perde pas.
function showFailure(error: unknown): void {
  if (!(error instanceof ApiProblemError)) {
    failure.value = messageOnly(UNAVAILABLE_MESSAGE);
    return;
  }
  failure.value = describeFailure(error);
  if (error.status === UNAUTHORIZED_STATUS) {
    store.clear();
  }
  if (error.status === TOO_MANY_REQUESTS_STATUS) {
    countdown.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
  }
}

async function search(): Promise<void> {
  if (!canSearch.value) {
    return;
  }
  isSearching.value = true;
  failure.value = null;
  try {
    const prescription = await searchPrescription(code.value);
    store.open(prescription, code.value);
    history.pushState(null, '', PRESCRIPTION_PATH);
    emit('opened');
  } catch (error) {
    showFailure(error);
  } finally {
    isSearching.value = false;
  }
}
</script>

<template>
  <section class="panel" aria-labelledby="counter-title">
    <h1 id="counter-title">Retrouver une ordonnance</h1>

    <form class="search" @submit.prevent="search">
      <label for="prescription-code">Code de l'ordonnance</label>
      <div class="search-row">
        <input
          id="prescription-code"
          ref="codeInput"
          class="code-input"
          type="text"
          inputmode="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          aria-describedby="code-help code-feedback"
          :value="formatCode(code)"
          @input="updateCode"
        />
        <button type="submit" class="primary" :disabled="!canSearch">Rechercher</button>
      </div>
      <p id="code-help" class="help">12 caractères, comme sur l'écran de la patiente.</p>

      <div id="code-feedback" aria-live="polite">
        <div v-if="failure" class="error-text">
          <span v-if="failure.badge" class="badge">{{ failure.badge }}</span>
          <p>{{ failure.message }}</p>
          <p v-if="failure.detail">{{ failure.detail }}</p>
        </div>
        <p v-if="isRetryBlocked" class="retry">Réessayez dans {{ retrySecondsLeft }} s</p>
      </div>

      <div class="scan-actions">
        <button type="button" class="secondary" @click="focusCodeInput">Scanner le QR code</button>
        <button
          v-if="canUseCamera && !isCameraOpen"
          type="button"
          class="secondary"
          @click="isCameraOpen = true"
        >
          Scanner avec la caméra
        </button>
      </div>
      <QrCameraScanner v-if="isCameraOpen" @code="useScannedCode" @close="closeCamera" />
    </form>
  </section>
</template>

<style scoped>
.search {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

label {
  font-weight: 600;
}

.search-row {
  display: flex;
  gap: 12px;
}

.code-input {
  flex: 1;
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 8px;
  font-size: 22px;
  font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  letter-spacing: 2px;
  text-transform: uppercase;
}

.help {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}

.error-text p {
  margin: 0;
}

.error-text .badge {
  margin-bottom: 6px;
}

.error-text p + p {
  margin-top: 4px;
}

.retry {
  margin: 4px 0 0;
  font-weight: 600;
}

.scan-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 8px;
}

@media (max-width: 520px) {
  .search-row {
    flex-direction: column;
  }
}
</style>
