import {
  MODEL_PRESETS,
  applyModelPresetsOverride
} from '../provider-schema'
import {
  PROTOCOL_TEMPLATES,
  applyProtocolCatalogOverride,
  serializeModelRules
} from '../protocol-templates'
import {
  OFFICIAL_CONTRACTS,
  applyContractCatalogOverride
} from '../model-contracts'
import type { CatalogSnapshot } from './hydrate'

export function currentCatalogSnapshot(): CatalogSnapshot {
  return {
    schemaVersion: 1,
    presets: [...MODEL_PRESETS],
    protocolTemplates: [...PROTOCOL_TEMPLATES],
    modelRules: serializeModelRules(),
    contracts: { ...OFFICIAL_CONTRACTS }
  }
}

export function applyCatalogSnapshot(snapshot: CatalogSnapshot): void {
  applyModelPresetsOverride(snapshot.presets)
  applyProtocolCatalogOverride(snapshot.protocolTemplates, snapshot.modelRules)
  applyContractCatalogOverride(snapshot.contracts)
}
