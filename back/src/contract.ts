import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Le back valide les requêtes et filtre ses réponses avec les schémas du contrat lui-même :
// le contrat reste la seule source de vérité, et un champ absent du schéma ne peut pas sortir.
const CONTRACTS_DIRECTORY = join(import.meta.dirname, '..', '..', 'contracts');
export const COUNTER_CONTRACT_PATH = join(CONTRACTS_DIRECTORY, 'pharmarelais-comptoir.openapi.json');
export const PARTNER_CONTRACT_PATH = join(CONTRACTS_DIRECTORY, 'medislot-partenaire.openapi.json');

const OPENAPI_REF_PREFIX = '#/components/schemas/';

export interface ContractSchema {
  $id: string;
  [keyword: string]: unknown;
}

interface OpenApiDocument {
  components: { schemas: Record<string, Record<string, unknown>> };
}

// Fastify retrouve un schéma partagé par son $id : « #/components/schemas/Ligne » devient « Ligne# ».
function rewriteReferences(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(rewriteReferences);
  }
  if (typeof node !== 'object' || node === null) {
    return node;
  }
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => {
      const isOpenApiReference = key === '$ref' && typeof value === 'string' && value.startsWith(OPENAPI_REF_PREFIX);
      return [key, isOpenApiReference ? `${value.slice(OPENAPI_REF_PREFIX.length)}#` : rewriteReferences(value)];
    }),
  );
}

export function loadContractSchemas(contractPath: string): ContractSchema[] {
  const contract = JSON.parse(readFileSync(contractPath, 'utf8')) as OpenApiDocument;
  return Object.entries(contract.components.schemas).map(([name, schema]) => ({
    ...(rewriteReferences(schema) as Record<string, unknown>),
    $id: name,
  }));
}
