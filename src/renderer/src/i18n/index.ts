import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import {
  FALLBACK_LANGUAGE,
  languageDef,
  setSharedLanguage,
  setSharedTranslate,
  type LanguageCode
} from '@shared/i18n'
import { NAMESPACES, resources } from '@shared/i18n/resources'

export async function initRendererI18n(
  language: LanguageCode
): Promise<void> {
  await i18n.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: FALLBACK_LANGUAGE,
    ns: [...NAMESPACES],
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    returnNull: false
  })
  setSharedTranslate((namespace, key, params) =>
    (
      i18n.t as unknown as (
        key: string,
        options?: Record<string, unknown>
      ) => string
    )(key, { ns: namespace, ...(params ?? {}) })
  )
  setSharedLanguage(() => i18n.language)
  applyDocumentLanguage(language)
}

export function applyDocumentLanguage(language: LanguageCode): void {
  const def = languageDef(language)
  document.documentElement.lang = def.code
  document.documentElement.dir = def.dir
}

export async function changeRendererLanguage(
  language: LanguageCode
): Promise<void> {
  await i18n.changeLanguage(language)
  applyDocumentLanguage(language)
}

export default i18n
