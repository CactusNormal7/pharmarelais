// Demandes de validation transmises par les préparateurs, en attente d'un pharmacien.
// Une seule demande par ordonnance : un second envoi ne crée pas de doublon.
export interface ValidationRequest {
  prescriptionId: string;
  requestedBy: string;
  pharmacy: string;
  requestedAt: string;
}

export interface ValidationQueue {
  request(validation: ValidationRequest): void;
  resolve(prescriptionId: string): void;
  pending(): ValidationRequest[];
}

export function createValidationQueue(): ValidationQueue {
  const requests = new Map<string, ValidationRequest>();
  return {
    request: (validation) => {
      if (!requests.has(validation.prescriptionId)) {
        requests.set(validation.prescriptionId, validation);
      }
    },
    resolve: (prescriptionId) => {
      requests.delete(prescriptionId);
    },
    pending: () => [...requests.values()],
  };
}
