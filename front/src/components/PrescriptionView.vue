<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ApiProblemError, UNAVAILABLE_MESSAGE, fetchMe } from '../api';
import { actionForRole, describeFailure, describeSuccess, type DispenseFailure } from '../dispense';
import { formatDate, todayInParis } from '../format';
import { describeRenewal } from '../renewal';
import { usePrescriptionStore } from '../stores/prescription';
import type { Prescription, Role } from '../types';

const UNAUTHORIZED_STATUS = 401;
const SINGLE_DISPENSE_TOTAL = 1;

const props = defineProps<{ prescription: Prescription }>();
const emit = defineEmits<{ back: []; sessionExpired: [message: string] }>();

const store = usePrescriptionStore();
const role = ref<Role | null>(null);
const successMessage = ref<string | null>(null);
const failure = ref<DispenseFailure | null>(null);
const isSending = ref(false);

const renewal = computed(() => describeRenewal(props.prescription.renouvellement, todayInParis()));
// L'état du renouvellement date de la recherche : après une délivrance réussie il serait faux
// (« Possible depuis le… » pour celle qu'on vient de faire). Le bandeau de succès donne déjà la suite.
const isRenewalStateShown = computed(() => successMessage.value === null);
const isRenewable = computed(() => props.prescription.renouvellement.total > SINGLE_DISPENSE_TOTAL);
const action = computed(() => (role.value === null ? null : actionForRole(role.value)));
const isActionShown = computed(
  () =>
    action.value !== null &&
    renewal.value.canDispense &&
    successMessage.value === null &&
    !(failure.value?.hidesAction ?? false),
);

function unavailableFailure(): DispenseFailure {
  return { message: UNAVAILABLE_MESSAGE, detail: null, badge: null, hidesAction: false };
}

function showFailure(error: unknown): void {
  if (!(error instanceof ApiProblemError)) {
    failure.value = unavailableFailure();
    return;
  }
  if (error.status === UNAUTHORIZED_STATUS) {
    emit('sessionExpired', error.problem.title);
    return;
  }
  failure.value = describeFailure(error);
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
  failure.value = null;
  try {
    const result = await action.value.send(props.prescription.id, store.code);
    successMessage.value = describeSuccess(result);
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
    <div class="title-row">
      <h1 id="prescription-title">Ordonnance</h1>
      <span v-if="failure?.badge" class="badge">{{ failure.badge }}</span>
    </div>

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

    <div v-if="isRenewable && isRenewalStateShown" class="renewal">
      <p v-if="renewal.progress" class="renewal-progress">{{ renewal.progress }}</p>
      <progress
        :value="prescription.renouvellement.effectuees"
        :max="prescription.renouvellement.total"
        :aria-label="`${prescription.renouvellement.effectuees} délivrance(s) sur ${prescription.renouvellement.total}`"
      />
    </div>

    <h2>Médicaments</h2>
    <ul class="lines">
      <li v-for="(line, index) in prescription.lignes" :key="index">
        <strong>{{ line.medicament }}</strong> · {{ line.posologie }} · {{ line.duree }}
      </li>
    </ul>

    <p v-if="renewal.notice && isRenewalStateShown" class="banner" :class="{ warning: renewal.isWaiting }">
      {{ renewal.notice }}
    </p>

    <div aria-live="polite">
      <p v-if="successMessage" class="banner success">{{ successMessage }}</p>
      <div v-if="failure" class="banner failure" role="alert">
        <p>{{ failure.message }}</p>
        <p v-if="failure.detail">{{ failure.detail }}</p>
      </div>
    </div>

    <div class="actions">
      <button type="button" class="secondary" @click="emit('back')">Retour</button>
      <button v-if="isActionShown && action" type="button" class="primary" :disabled="isSending" @click="sendAction">
        {{ action.label }}{{ renewal.buttonSuffix }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}

.title-row h1 {
  margin: 0;
}

.badge {
  padding: 4px 10px;
  border-radius: 999px;
  background: #fbe4df;
  color: var(--error);
  font-size: 13px;
  font-weight: 700;
}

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

.renewal {
  margin-bottom: 24px;
}

.renewal-progress {
  margin: 0 0 6px;
  font-weight: 600;
}

.renewal progress {
  width: 100%;
  height: 10px;
  accent-color: var(--primary);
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

.banner {
  margin: 0 0 12px;
  padding: 12px 16px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: #eef5fa;
}

.banner p {
  margin: 0;
}

.banner p + p {
  margin-top: 4px;
}

.warning {
  border-color: #f0c48a;
  background: #fff4e5;
  color: #7a4a0c;
}

.success {
  border-color: #b6decf;
  background: #eaf7f1;
  color: #17634c;
}

.failure {
  border-color: #efc7ba;
  background: #fff1ec;
  color: var(--error);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 16px;
}
</style>
