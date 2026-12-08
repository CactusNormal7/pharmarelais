// Journal d'audit : qui a délivré quelle ordonnance, dans quelle pharmacie, et quand.
export interface DispenseEntry {
  prescriptionId: string;
  numero: number;
  pharmacistRpps: string;
  pharmacy: string;
  dispensedAt: string;
}

export interface DispenseJournal {
  record(entry: DispenseEntry): void;
  entries(): readonly DispenseEntry[];
}

export function createDispenseJournal(): DispenseJournal {
  const entries: DispenseEntry[] = [];
  return {
    record: (entry) => {
      entries.push(entry);
    },
    entries: () => entries,
  };
}
