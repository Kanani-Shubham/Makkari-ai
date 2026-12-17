import { create } from 'zustand';
import { ChatAttachment } from '@/lib/ai/types';

export interface FileViewerState {
  isOpen: boolean;
  isFullscreen: boolean;
  activeAttachment: ChatAttachment | null;
  targetPage: number;
  targetRowNumber: number | null;
  zoom: number; // percentage, e.g. 100, 83, 75
  allFiles: ChatAttachment[]; // list of files in conversation for document selector dropdown

  // Actions
  openFile: (
    attachment: ChatAttachment,
    options?: {
      page?: number;
      row?: number;
      allFiles?: ChatAttachment[];
    }
  ) => void;
  closeViewer: () => void;
  toggleFullscreen: () => void;
  setZoom: (zoom: number) => void;
  setPage: (page: number) => void;
  setTargetRow: (row: number | null) => void;
  switchFile: (attachment: ChatAttachment) => void;
  setAllFiles: (files: ChatAttachment[]) => void;
}

export const useFileViewerStore = create<FileViewerState>((set) => ({
  isOpen: false,
  isFullscreen: false,
  activeAttachment: null,
  targetPage: 1,
  targetRowNumber: null,
  zoom: 100,
  allFiles: [],

  openFile: (attachment, options) => {
    set((state) => {
      const files = options?.allFiles || (state.allFiles.length > 0 ? state.allFiles : [attachment]);
      // Ensure the newly opened file is in the allFiles list
      const hasFile = files.some((f) => f.id === attachment.id);
      const mergedFiles = hasFile ? files : [...files, attachment];

      return {
        isOpen: true,
        activeAttachment: attachment,
        targetPage: options?.page || 1,
        targetRowNumber: options?.row || null,
        zoom: 100,
        allFiles: mergedFiles,
      };
    });
  },

  closeViewer: () =>
    set({
      isOpen: false,
      isFullscreen: false,
      activeAttachment: null,
      targetRowNumber: null,
    }),

  toggleFullscreen: () =>
    set((state) => ({
      isFullscreen: !state.isFullscreen,
    })),

  setZoom: (zoom) =>
    set({
      zoom: Math.min(250, Math.max(30, zoom)),
    }),

  setPage: (page) =>
    set({
      targetPage: Math.max(1, page),
    }),

  setTargetRow: (row) =>
    set({
      targetRowNumber: row,
    }),

  switchFile: (attachment) =>
    set({
      activeAttachment: attachment,
      targetPage: 1,
      targetRowNumber: null,
    }),

  setAllFiles: (files) =>
    set({
      allFiles: files,
    }),
}));
