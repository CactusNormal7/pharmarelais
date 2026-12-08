import { loadConfig } from '../src/config.ts';
import { buildMediSlotFake } from './medislotFake.ts';

// Lance le faux MediSlot avec les mêmes identifiants client que le back.
const config = loadConfig();

const fake = buildMediSlotFake({
  clientId: config.medislotClientId,
  clientSecret: config.medislotClientSecret,
});

await fake.listen({ host: config.host, port: config.medislotPort });
