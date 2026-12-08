import { describe, expect, it } from 'vitest';
import { COUNTER_CONTRACT_PATH, loadContractSchemas, PARTNER_CONTRACT_PATH } from './contract.ts';

describe('loadContractSchemas', () => {
  it('reprend chaque schéma du contrat du comptoir sous son nom', () => {
    const schemas = loadContractSchemas(COUNTER_CONTRACT_PATH);
    const ids = schemas.map((schema) => schema.$id);

    expect(ids).toEqual(
      expect.arrayContaining(['CodeRequest', 'Moi', 'OrdonnanceComptoir', 'Ligne', 'Renouvellement', 'Delivrance', 'Problem']),
    );
  });

  it('réécrit les références internes pour Fastify', () => {
    const prescription = loadContractSchemas(COUNTER_CONTRACT_PATH).find((schema) => schema.$id === 'OrdonnanceComptoir');

    expect(JSON.stringify(prescription)).toContain('"$ref":"Ligne#"');
    expect(JSON.stringify(prescription)).not.toContain('#/components/schemas/');
  });

  it('lit aussi le contrat partenaire', () => {
    const ids = loadContractSchemas(PARTNER_CONTRACT_PATH).map((schema) => schema.$id);

    expect(ids).toEqual(expect.arrayContaining(['DispenseRequest', 'Ordonnance']));
  });
});
