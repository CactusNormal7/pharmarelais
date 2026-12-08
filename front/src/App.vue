<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import CounterSearch from './components/CounterSearch.vue';
import PrescriptionView from './components/PrescriptionView.vue';
import { COUNTER_PATH, resolveView } from './navigation';
import { usePrescriptionStore } from './stores/prescription';

const store = usePrescriptionStore();
const view = ref<'counter' | 'prescription'>('counter');
const counterMessage = ref<string | null>(null);

function applyLocation(): void {
  const resolution = resolveView(location.pathname, store.prescription !== null);
  if (resolution.redirectTo !== null) {
    history.replaceState(null, '', resolution.redirectTo);
  }
  if (resolution.view === 'counter') {
    store.clear();
  }
  view.value = resolution.view;
}

function backToCounter(message: string | null = null): void {
  counterMessage.value = message;
  history.pushState(null, '', COUNTER_PATH);
  applyLocation();
}

function openPrescription(): void {
  counterMessage.value = null;
  applyLocation();
}

onMounted(() => {
  applyLocation();
  window.addEventListener('popstate', applyLocation);
});

onBeforeUnmount(() => window.removeEventListener('popstate', applyLocation));
</script>

<template>
  <header class="header">
    <span class="brand">PharmaRelais · Comptoir</span>
  </header>

  <main class="main">
    <CounterSearch v-if="view === 'counter'" :initial-message="counterMessage" @opened="openPrescription" />

    <PrescriptionView
      v-else-if="store.prescription"
      :prescription="store.prescription"
      @back="backToCounter()"
      @session-expired="backToCounter"
    />
  </main>
</template>

<style>
:root {
  --text: #17334a;
  --muted: #526b7c;
  --line: #c9d7e1;
  --surface: #ffffff;
  --background: #f5f8fa;
  --primary: #0873b9;
  --primary-hover: #05598f;
  --error: #a33823;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
  color: var(--text);
  background: var(--background);
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: var(--background);
}

button,
input {
  font: inherit;
}

button:focus-visible,
input:focus-visible {
  outline: 3px solid #ec8d25;
  outline-offset: 2px;
}

.header {
  padding: 18px 16px;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}

.brand {
  display: block;
  max-width: 760px;
  margin: 0 auto;
  font-weight: 700;
  color: var(--primary);
}

.main {
  max-width: 760px;
  margin: 0 auto;
  padding: 32px 16px;
}

.panel {
  padding: 28px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.panel h1 {
  margin: 0 0 20px;
  font-size: 24px;
}

.primary,
.secondary {
  padding: 12px 20px;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
}

.primary {
  border: 0;
  background: var(--primary);
  color: #ffffff;
}

.primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.primary:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.secondary {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--primary);
}

.error-text {
  margin: 4px 0 0;
  color: var(--error);
}

.badge {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  background: #fbe4df;
  color: var(--error);
  font-size: 13px;
  font-weight: 700;
}

@media (max-width: 520px) {
  .panel {
    padding: 20px;
  }
}
</style>
