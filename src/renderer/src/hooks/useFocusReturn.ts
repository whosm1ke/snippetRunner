// useFocusReturn.ts — puts the focus back into the search box when the last
// dialog or screen closes. The element that had it is gone by then, so
// without this the focus is nowhere: what the user types next to search is
// lost, and a digit runs a snippet.
import { useEffect, useRef } from 'react';
import { dom } from '../../modules/dom';
import { isAnyScreenOpen, isAnySurfaceOpen } from '../lib/surfaces';
import { useBatchStore } from '../store/useBatchStore';
import { useCommandPaletteStore } from '../store/useCommandPaletteStore';
import { useDetailsStore } from '../store/useDetailsStore';
import { useEditorStore } from '../store/useEditorStore';
import { useGroupDetailsStore } from '../store/useGroupDetailsStore';
import { useGroupsStore } from '../store/useGroupsStore';
import { useHealthStore } from '../store/useHealthStore';
import { useHistoryStore } from '../store/useHistoryStore';
import { usePipelinesStore } from '../store/usePipelinesStore';
import { useScheduleOverviewStore } from '../store/useScheduleStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTemplateStore } from '../store/useTemplateStore';
import { useTerminalHistoryStore } from '../store/useTerminalHistoryStore';
import { useVariablesOpen } from '../store/useVariablesStore';

export function useFocusReturn(): void {
  // Read only to be called again whenever any of them opens or closes;
  // isAnySurfaceOpen() below is the one that knows the answer.
  useBatchStore(); useCommandPaletteStore(); useDetailsStore(); useEditorStore(); useGroupDetailsStore(); useGroupsStore(); useHealthStore();
  useHistoryStore(); usePipelinesStore(); useScheduleOverviewStore(); useSettingsStore(); useTemplateStore(); useTerminalHistoryStore(); useVariablesOpen();

  const wasOpen = useRef(false);
  useEffect(() => {
    dom.home.inert = isAnyScreenOpen(); // Tab must not walk through a list nobody can see
    const open = isAnySurfaceOpen();
    // A dialog gives the focus back to the button that opened it (dialogFocus.ts); this is for when that is gone too.
    // A screen opened from the nav bar leaves the focus on its button there, which is no place to go on from.
    const at = document.activeElement;
    if (wasOpen.current && !open && (!at || at === document.body || at.closest('.nav-bar'))) dom.searchInput.focus();
    wasOpen.current = open;
  });
}
