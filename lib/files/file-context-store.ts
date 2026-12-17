/**
 * Makkari AI — File Context Store
 * Tracks active conversation attachments, caches parsed FileIntelligence,
 * and allows file tools to query datasets seamlessly.
 */

import { FileIntelligence } from './file-intelligence';

class FileContextStore {
  private static instance: FileContextStore;
  // Key: chatId -> Map<fileId, FileIntelligence>
  private conversationFiles: Map<string, Map<string, FileIntelligence>> = new Map();
  // Key: fileId -> FileIntelligence (global fast lookup)
  private globalFileIndex: Map<string, FileIntelligence> = new Map();

  private constructor() {}

  public static getInstance(): FileContextStore {
    if (!FileContextStore.instance) {
      FileContextStore.instance = new FileContextStore();
    }
    return FileContextStore.instance;
  }

  /**
   * Register or update a file for a conversation
   */
  public registerFile(chatId: string, file: FileIntelligence) {
    if (!this.conversationFiles.has(chatId)) {
      this.conversationFiles.set(chatId, new Map());
    }
    this.conversationFiles.get(chatId)!.set(file.id, file);
    this.globalFileIndex.set(file.id, file);
    // Also index by filename for flexible resolution
    this.globalFileIndex.set(file.name.toLowerCase(), file);
  }

  /**
   * Register multiple files for a conversation
   */
  public registerFiles(chatId: string, files: FileIntelligence[]) {
    for (const f of files) {
      this.registerFile(chatId, f);
    }
  }

  /**
   * Resolve a file for a conversation.
   * If fileId is provided, matches by id or filename.
   * If fileId is not provided, returns the single active file if only 1 file is attached.
   */
  public resolveFile(chatId?: string, fileIdOrName?: string): FileIntelligence | undefined {
    // 1. Direct match by ID
    if (fileIdOrName && this.globalFileIndex.has(fileIdOrName)) {
      return this.globalFileIndex.get(fileIdOrName);
    }

    // 2. Direct match by lowercase filename
    if (fileIdOrName && this.globalFileIndex.has(fileIdOrName.toLowerCase())) {
      return this.globalFileIndex.get(fileIdOrName.toLowerCase());
    }

    // 3. Conversation-scoped lookup
    if (chatId && this.conversationFiles.has(chatId)) {
      const chatMap = this.conversationFiles.get(chatId)!;
      if (fileIdOrName) {
        for (const [id, f] of chatMap.entries()) {
          if (id === fileIdOrName || f.name.toLowerCase() === fileIdOrName.toLowerCase()) {
            return f;
          }
        }
      } else {
        // Return latest attached file
        const all = Array.from(chatMap.values());
        if (all.length > 0) {
          return all[all.length - 1];
        }
      }
    }

    // 4. Fallback: if only 1 file exists globally in memory, return it
    if (!fileIdOrName && this.globalFileIndex.size > 0) {
      const first = this.globalFileIndex.values().next().value;
      if (first) return first;
    }

    return undefined;
  }

  /**
   * Get all files for a conversation
   */
  public getFilesForConversation(chatId: string): FileIntelligence[] {
    const chatMap = this.conversationFiles.get(chatId);
    if (!chatMap) return [];
    return Array.from(chatMap.values());
  }

  /**
   * Clear memory for a conversation
   */
  public clearConversation(chatId: string) {
    const chatMap = this.conversationFiles.get(chatId);
    if (chatMap) {
      for (const id of chatMap.keys()) {
        this.globalFileIndex.delete(id);
      }
      this.conversationFiles.delete(chatId);
    }
  }
}

export const fileContextStore = FileContextStore.getInstance();
