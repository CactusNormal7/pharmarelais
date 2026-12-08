import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { Prescription } from '../types';

// L'ordonnance et son code ne vivent qu'en mémoire : rien dans l'adresse ni dans le stockage
// du navigateur. Un rechargement les perd volontairement, ce qui renvoie au comptoir.
export const usePrescriptionStore = defineStore('prescription', () => {
  const prescription = ref<Prescription | null>(null);
  const code = ref<string | null>(null);

  function open(openedPrescription: Prescription, openedCode: string): void {
    prescription.value = openedPrescription;
    code.value = openedCode;
  }

  function clear(): void {
    prescription.value = null;
    code.value = null;
  }

  return { prescription, code, open, clear };
});
