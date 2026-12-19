import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_AVATAR_ID,
  type StoredAvatarMetadata,
} from '../lib/avatarStorage';
import { isBuiltInAvatarId } from '../lib/defaultAvatars';
import {
  createPersonality,
  deletePersonality,
  duplicatePersonality,
  loadPersonalities,
  resolvePersonalityVoiceSettings,
  savePersonalities,
  updatePersonality,
  type PersonalityDraft,
  type PersonalityItem,
} from '../lib/personalityStorage';
import { CUSTOM_PERSONALITY_ID } from '../personalities';

export interface PersonalityRuntimePatch {
  personalityId: string;
  speaker: string;
  geminiTtsCustomVoiceId: string;
  geminiTtsPrompt: string;
  kokoroVoice: string;
  avatarId: string;
}

interface UsePersonalitiesOptions {
  activePersonalityId: string;
  storedAvatars: StoredAvatarMetadata[];
  avatarsLoaded: boolean;
  onApplyRuntimeSettings: (patch: PersonalityRuntimePatch) => void;
  onSelectCustomPersonality: () => void;
}

export function usePersonalities({
  activePersonalityId,
  storedAvatars,
  avatarsLoaded,
  onApplyRuntimeSettings,
  onSelectCustomPersonality,
}: UsePersonalitiesOptions) {
  const [personalities, setPersonalities] = useState<PersonalityItem[]>(() =>
    loadPersonalities(),
  );
  const [personalityWarning, setPersonalityWarning] = useState<string | null>(
    null,
  );

  useEffect(() => {
    savePersonalities(personalities);
  }, [personalities]);

  const activePersonality = useMemo(
    () => personalities.find((item) => item.id === activePersonalityId),
    [activePersonalityId, personalities],
  );

  const applyPersonality = useCallback(
    (item: PersonalityItem) => {
      const resolvedVoices = resolvePersonalityVoiceSettings(item);
      const warnings = [...resolvedVoices.warnings];

      let resolvedAvatarId = item.avatarId || DEFAULT_AVATAR_ID;
      if (
        !isBuiltInAvatarId(resolvedAvatarId) &&
        avatarsLoaded &&
        !storedAvatars.some((avatar) => avatar.id === resolvedAvatarId)
      ) {
        resolvedAvatarId = DEFAULT_AVATAR_ID;
        warnings.push(
          `O avatar salvo para "${item.name}" não foi encontrado. Usando o avatar padrão (Miko).`,
        );
      }

      setPersonalityWarning(warnings.length > 0 ? warnings.join(' ') : null);
      onApplyRuntimeSettings({
        personalityId: item.id,
        speaker: resolvedVoices.speaker,
        geminiTtsCustomVoiceId: resolvedVoices.geminiTtsCustomVoiceId,
        geminiTtsPrompt: resolvedVoices.geminiTtsPrompt,
        kokoroVoice: resolvedVoices.kokoroVoice,
        avatarId: resolvedAvatarId,
      });
    },
    [avatarsLoaded, onApplyRuntimeSettings, storedAvatars],
  );

  const selectPersonality = useCallback(
    (id: string) => {
      if (id === CUSTOM_PERSONALITY_ID) {
        setPersonalityWarning(null);
        onSelectCustomPersonality();
        return;
      }
      const found = personalities.find((item) => item.id === id);
      if (!found) {
        const fallback = personalities[0];
        if (fallback) {
          setPersonalityWarning(
            `Personalidade selecionada não encontrada. Usando "${fallback.name}".`,
          );
          applyPersonality(fallback);
        }
        return;
      }
      applyPersonality(found);
    },
    [applyPersonality, onSelectCustomPersonality, personalities],
  );

  const createNewPersonality = useCallback(
    (draft: PersonalityDraft): PersonalityItem => {
      const { item, list } = createPersonality(draft, personalities);
      setPersonalities(list);
      applyPersonality(item);
      return item;
    },
    [applyPersonality, personalities],
  );

  const editPersonality = useCallback(
    (id: string, draft: Partial<PersonalityDraft>) => {
      const nextList = updatePersonality(id, draft, personalities);
      setPersonalities(nextList);
      if (id === activePersonalityId) {
        const updated = nextList.find((item) => item.id === id);
        if (updated) {
          applyPersonality(updated);
        }
      }
    },
    [activePersonalityId, applyPersonality, personalities],
  );

  const duplicateExistingPersonality = useCallback(
    (id: string): PersonalityItem | null => {
      const result = duplicatePersonality(id, personalities);
      if (!result) return null;
      setPersonalities(result.list);
      applyPersonality(result.item);
      return result.item;
    },
    [applyPersonality, personalities],
  );

  const removePersonality = useCallback(
    (id: string): boolean => {
      const result = deletePersonality(id, personalities);
      if (result.blocked) {
        setPersonalityWarning(
          'É necessário manter pelo menos uma personalidade salva.',
        );
        return false;
      }
      setPersonalities(result.list);
      if (id === activePersonalityId) {
        const nextActive = result.list.find(
          (item) => item.id === result.nextActiveId,
        );
        if (nextActive) {
          applyPersonality(nextActive);
        }
      }
      return true;
    },
    [activePersonalityId, applyPersonality, personalities],
  );

  const clearPersonalityWarning = useCallback(() => {
    setPersonalityWarning(null);
  }, []);

  return {
    personalities,
    activePersonality,
    personalityWarning,
    clearPersonalityWarning,
    selectPersonality,
    createNewPersonality,
    editPersonality,
    duplicateExistingPersonality,
    removePersonality,
  };
}
