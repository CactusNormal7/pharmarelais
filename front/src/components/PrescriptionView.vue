<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ApiProblemError, UNAVAILABLE_MESSAGE, fetchMe } from '../api';
import { actionForRole } from '../dispense';
import { formatDate } from '../format';
import { usePrescriptionStore } from '../stores/prescription';
import type { Prescription, Role } from '../types';

const UNAUTHORIZED_STATUS = 401;

const props = defineProps<{ prescription: Prescription }>();
const emit = defineEmits<{ back: []; sessionExpired: [message: string] }>();

const store = usePrescriptionStore();
const role = ref<Role | null>(null);
const errorMessage = ref<string | null>(null);
const isSending = ref(false);

const action = computed(() => (role.value === null ? null : actionForRole(role.value)));

function showFailure(error: unknown): void {
  if (!(error instanceof ApiProblemError)) {
    errorMessage.value = UNAVAILABLE_MESSAGE;
    return;
  }
  if (error.status === UNAUTHORIZED_STATUS) {
    emit('sessionExpired', error.problem.title);
    return;
  }
  errorMessage.value = error.problem.title;
}

async function loadRole(): Promise<void> {
  try {
    role.value = (await fetchMe()).role;
  } catch (error) {
    showFailure(error);
  }
}

async function sendAction(): Promise<void> {
  if (action.value === null || store.code === null || isSending.value) {
    return;
  }
  isSending.value = true;
  errorMessage.value = null;
  try {
    await action.value.send(props.prescription.id, store.code);
  } catch (error) {
    showFailure(error);
  } finally {
    isSending.value = false;
  }
}

onMounted(loadRole);
</script>

<template>
  <section class="panel" aria-labelledby="prescription-title">
    <h1 id="prescription-title">Ordonnance</h1>

    <dl class="details">
      <div>
        <dt>Patient</dt>
        <dd>
          {{ prescription.patient.prenom }} {{ prescription.patient.nom }} · né(e) le
          {{ formatDate(prescription.patient.dateNaissance) }}
        </dd>
      </div>
      <div>
        <dt>Prescripteur</dt>
        <dd>
          {{ prescription.prescripteur.nom }}, {{ prescription.prescripteur.specialite }} · RPPS
          {{ prescription.prescripteur.rpps }}
        </dd>
      </div>
      <div>
        <dt>Validité</dt>
        <dd>
          Émise le {{ formatDate(prescription.emiseLe) }} · valable jusqu'au
          {{ formatDate(prescription.valableJusquAu) }}
        </dd>
      </div>
    </dl>

    <h2>Médicaments</h2>
    <ul class="lines">
      <li v-for="(line, index) in prescription.lignes" :key="index">
        <strong>{{ line.medicament }}</strong> · {{ line.posologie }} · {{ line.duree }}
      </li>
    </ul>

    <p v-if="errorMessage" class="error-text" role="alert">{{ errorMessage }}</p>

    <div class="actions">
      <button type="button" class="secondary" @click="emit('back')">Retour</button>
      <button v-if="action" type="button" class="primary" :disabled="isSending" @click="sendAction">
        {{ action.label }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.details {
  display: grid;
  gap: 12px;
  margin: 0 0 24px;
}

.details dt {
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
}

.details dd {
  margin: 2px 0 0;
}

h2 {
  margin: 0 0 10px;
  font-size: 18px;
}

.lines {
  margin: 0 0 24px;
  padding-left: 20px;
}

.lines li {
  margin-bottom: 6px;
  line-height: 1.5;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 16px;
}
</style>
