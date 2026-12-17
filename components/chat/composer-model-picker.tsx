import React, { useState, useMemo } from 'react';
import { useModelStore, ReasoningEffort } from '@/lib/store/use-model-store';
import { useChatStore } from '@/lib/store/use-chat-store';
import { ProviderId, MakkariModel } from '@/lib/ai/types';
import { ChevronDown, Check, Server, Cpu, Zap, Brain, Sliders, RefreshCw, Search, X, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ComposerModelPickerProps {
  chatId?: string;
}

type ModelPricingFilter = 'all' | 'free' | 'paid';

export function ComposerModelPicker({ chatId }: ComposerModelPickerProps = {}) {
  const {
    selectedProvider,
    selectedModel,
    selectedEffort,
    providers,
    setSelectedProvider,
    setSelectedModel,
    setSelectedEffort,
    refreshAllModels,
    isLoadingDiscovery,
  } = useModelStore();

  const { activeChatId, updateChatModel } = useChatStore();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'models' | 'effort'>('models');
  const [searchQuery, setSearchQuery] = useState('');
  const [pricingFilter, setPricingFilter] = useState<ModelPricingFilter>('all');

  const currentProvider = providers[selectedProvider];
  const currentModelSpec = currentProvider?.models.find((m) => m.id === selectedModel) || {
    id: selectedModel,
    name: selectedModel,
    badge: undefined,
    capabilities: {
      reasoning: { supported: false, visible: false, configurable: false },
    },
  };

  const isReasoningConfigurable =
    'capabilities' in currentModelSpec &&
    currentModelSpec.capabilities &&
    currentModelSpec.capabilities.reasoning &&
    currentModelSpec.capabilities.reasoning.configurable;

  const effortLabels: Record<string, { title: string; desc: string }> = {
    low: { title: 'Low / Fast', desc: 'Minimal thinking tokens for rapid responses' },
    medium: { title: 'Medium / Balanced', desc: 'Standard reasoning depth for most tasks' },
    high: { title: 'High / Deep', desc: 'Extended reasoning chain for complex reasoning' },
    fast: { title: 'Fast', desc: 'Speed optimized for rapid tasks' },
    balanced: { title: 'Balanced', desc: 'Smart reasoning and fast responses' },
    deep: { title: 'Deep Thinking', desc: 'Extended reasoning chain for complex problems' },
  };

  // Helper to determine if a model is genuinely free ($0 prompt & completion, :free suffix, or Free Endpoint)
  const isModelFree = (model: MakkariModel): boolean => {
    if (model.badge === 'FREE' || model.badge === '$0' || model.badge === 'Free Endpoint') return true;
    if (model.id.endsWith(':free')) return true;
    if (model.metadata && typeof model.metadata === 'object') {
      const meta = model.metadata as Record<string, any>;
      if (meta.isFree === true || meta.accessType === 'free_endpoint') return true;
      if (meta.pricing && meta.pricing.prompt === '0' && meta.pricing.completion === '0') return true;
    }
    return false;
  };

  // Filter models based on search query and pricing filter
  const filteredProviders = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const result: Record<ProviderId, MakkariModel[]> = {} as any;

    (Object.keys(providers) as ProviderId[]).forEach((pId) => {
      const prov = providers[pId];
      const matched = prov.models.filter((model) => {
        const isFree = isModelFree(model);

        // Pricing filter
        if (pricingFilter === 'free' && !isFree) return false;
        if (pricingFilter === 'paid' && isFree) return false;

        // Search query filter
        if (!q) return true;

        const idMatch = model.id.toLowerCase().includes(q);
        const nameMatch = (model.displayName || model.name).toLowerCase().includes(q);
        const provMatch = prov.name.toLowerCase().includes(q);
        const badgeMatch = (model.badge || '').toLowerCase().includes(q);

        // Capability search
        const hasTools = !!model.capabilities?.tools;
        const hasThinking = !!model.capabilities?.reasoning?.supported;
        const hasVision = !!model.capabilities?.vision;
        const contextStr = model.contextWindow ? `${Math.round(model.contextWindow / 1000)}k` : '';

        if (q === 'free' && isFree) return true;
        if (q === 'tools' && hasTools) return true;
        if ((q === 'reasoning' || q === 'thinking') && hasThinking) return true;
        if (q === 'vision' && hasVision) return true;
        if (q === '1m' && (model.contextWindow || 0) >= 1000000) return true;
        if (contextStr.includes(q)) return true;

        return idMatch || nameMatch || provMatch || badgeMatch;
      });

      result[pId] = matched;
    });

    return result;
  }, [providers, searchQuery, pricingFilter]);

  const totalMatchingModels = useMemo(() => {
    return Object.values(filteredProviders).reduce((sum, models) => sum + models.length, 0);
  }, [filteredProviders]);

  const currentIsFree = isModelFree(currentModelSpec as MakkariModel);

  return (
    <div className="relative inline-block text-left min-w-0 shrink">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-xl bg-[#EFECE6]/70 dark:bg-[#2A2A2A]/70 hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] border border-[#E8E5E0] dark:border-[#2E2E2E] text-xs font-medium text-[#1A1A1A] dark:text-[#E5E5E5] transition-all cursor-pointer select-none max-w-[130px] xs:max-w-[160px] sm:max-w-[200px] md:max-w-[240px] min-w-0"
      >
        <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', currentIsFree ? 'bg-emerald-500' : 'bg-[#D97757]')} />
        <span className="font-semibold text-[#1A1A1A] dark:text-[#E5E5E5] truncate min-w-0 flex-1 text-left">
          {currentModelSpec.name}
        </span>
        {currentIsFree && (
          <span className="text-[9px] px-1 py-0.2 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold rounded shrink-0 hidden xs:inline">
            FREE
          </span>
        )}
        {isReasoningConfigurable && (
          <span className="text-[10px] text-[#6B6B6B] dark:text-[#9E9E9E] border-l border-[#E8E5E0] dark:border-[#2E2E2E] pl-1 font-normal capitalize shrink-0 hidden md:inline">
            {selectedEffort}
          </span>
        )}
        <ChevronDown className="w-3.5 h-3.5 text-[#6B6B6B] dark:text-[#9E9E9E] shrink-0" />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute left-0 bottom-full mb-2 w-[calc(100vw-2rem)] max-w-sm sm:max-w-md max-h-[min(30rem,calc(100vh-8rem))] flex flex-col z-50 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E8E5E0] dark:border-[#2E2E2E] shadow-2xl p-3 animate-in fade-in zoom-in-95 duration-150 text-xs">
            {/* Header Tabs & Refresh */}
            <div className="flex items-center justify-between border-b border-[#E8E5E0] dark:border-[#2E2E2E] pb-2 mb-2 px-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('models')}
                  className={cn(
                    'px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer',
                    activeTab === 'models'
                      ? 'bg-[#D97757]/10 text-[#D97757] font-semibold'
                      : 'text-[#6B6B6B] dark:text-[#9E9E9E] hover:bg-[#F7F6F3] dark:hover:bg-[#242424]'
                  )}
                >
                  Models
                </button>
                {isReasoningConfigurable && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('effort')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer',
                      activeTab === 'effort'
                        ? 'bg-[#D97757]/10 text-[#D97757] font-semibold'
                        : 'text-[#6B6B6B] dark:text-[#9E9E9E] hover:bg-[#F7F6F3] dark:hover:bg-[#242424]'
                    )}
                  >
                    Effort ({selectedEffort})
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => refreshAllModels()}
                disabled={isLoadingDiscovery}
                title="Refresh models from provider APIs"
                className="p-1 rounded-lg text-[#6B6B6B] dark:text-[#9E9E9E] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#242424] transition-colors cursor-pointer"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isLoadingDiscovery && 'animate-spin text-[#D97757]')} />
              </button>
            </div>

            {/* Tab 1: Models Picker */}
            {activeTab === 'models' && (
              <div className="space-y-2">
                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9E9E9E]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search models, providers, capabilities..."
                    className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-[#F7F6F3] dark:bg-[#242424] border border-[#E8E5E0] dark:border-[#2E2E2E] text-xs text-[#1A1A1A] dark:text-[#E5E5E5] placeholder-[#9E9E9E] focus:outline-none focus:border-[#D97757] transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9E9E9E] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Free / Paid Filter Tabs */}
                <div className="flex items-center gap-1 px-0.5">
                  <button
                    type="button"
                    onClick={() => setPricingFilter('all')}
                    className={cn(
                      'px-2 py-0.5 rounded-lg text-[10px] font-medium transition-colors cursor-pointer',
                      pricingFilter === 'all'
                        ? 'bg-[#1A1A1A] dark:bg-[#E5E5E5] text-white dark:text-[#1A1A1A] font-semibold'
                        : 'text-[#6B6B6B] dark:text-[#9E9E9E] hover:bg-[#F7F6F3] dark:hover:bg-[#242424]'
                    )}
                  >
                    All Models
                  </button>
                  <button
                    type="button"
                    onClick={() => setPricingFilter('free')}
                    className={cn(
                      'flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-medium transition-colors cursor-pointer',
                      pricingFilter === 'free'
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20'
                    )}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    Free ($0)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPricingFilter('paid')}
                    className={cn(
                      'px-2 py-0.5 rounded-lg text-[10px] font-medium transition-colors cursor-pointer',
                      pricingFilter === 'paid'
                        ? 'bg-[#1A1A1A] dark:bg-[#E5E5E5] text-white dark:text-[#1A1A1A] font-semibold'
                        : 'text-[#6B6B6B] dark:text-[#9E9E9E] hover:bg-[#F7F6F3] dark:hover:bg-[#242424]'
                    )}
                  >
                    Paid
                  </button>
                </div>

                {/* Models List */}
                <div className="max-h-75 overflow-y-auto pr-1 space-y-3">
                  {totalMatchingModels === 0 ? (
                    <div className="py-6 text-center text-xs text-[#9E9E9E]">
                      No models matching &ldquo;{searchQuery || pricingFilter}&rdquo;
                    </div>
                  ) : (
                    (Object.keys(providers) as ProviderId[]).map((provId) => {
                      const prov = providers[provId];
                      const provModels = filteredProviders[provId] || [];

                      if (provModels.length === 0) return null;

                      return (
                        <div key={provId} className="space-y-1">
                          {/* Provider Header */}
                          <div className="flex items-center justify-between px-1 py-0.5 text-[10px] font-semibold text-[#6B6B6B] dark:text-[#9E9E9E] uppercase tracking-wider">
                            <span className="flex items-center gap-1">
                              {prov.type === 'local' ? (
                                <Server className="w-3 h-3 text-[#A86A4A]" />
                              ) : (
                                <Cpu className="w-3 h-3 text-[#D97757]" />
                              )}
                              {prov.name}
                              <span className="text-[9px] font-normal text-[#9E9E9E] lowercase">
                                ({provModels.length})
                              </span>
                            </span>
                            <span className="font-normal lowercase">
                              {prov.type === 'local'
                                ? prov.status === 'connected'
                                  ? 'online'
                                  : 'unavailable'
                                : prov.hasKey
                                ? 'ready'
                                : 'key needed'}
                            </span>
                          </div>

                          {/* Model Items */}
                          <div className="space-y-0.5">
                            {provModels.map((model) => {
                              const isSelected = selectedProvider === provId && selectedModel === model.id;
                              const isUnavailable = model.availability === 'unavailable';
                              const hasTools = model.capabilities?.tools;
                              const hasThinking = model.capabilities?.reasoning?.supported;
                              const hasVision = model.capabilities?.vision;
                              const isFree = isModelFree(model);

                              const contextWindowStr = model.contextWindow
                                ? model.contextWindow >= 1000000
                                  ? `${(model.contextWindow / 1000000).toFixed(0)}M`
                                  : `${Math.round(model.contextWindow / 1000)}k`
                                : undefined;

                              return (
                                <button
                                  key={model.id}
                                  type="button"
                                  disabled={isUnavailable}
                                  onClick={() => {
                                    if (isUnavailable) return;
                                    setSelectedProvider(provId);
                                    setSelectedModel(model.id);
                                    const targetChatId = chatId || activeChatId;
                                    if (targetChatId) {
                                      updateChatModel(targetChatId, provId, model.id);
                                    }
                                    setIsOpen(false);
                                  }}
                                  className={cn(
                                    'w-full flex items-start justify-between p-2 rounded-xl text-left transition-all',
                                    isUnavailable
                                      ? 'opacity-50 cursor-not-allowed bg-transparent text-[#9E9E9E]'
                                      : isSelected
                                      ? 'bg-[#D97757]/10 border border-[#D97757]/30 text-[#D97757] cursor-pointer'
                                      : 'hover:bg-[#F7F6F3] dark:hover:bg-[#242424] text-[#1A1A1A] dark:text-[#E5E5E5] border border-transparent cursor-pointer'
                                  )}
                                >
                                  <div className="space-y-0.5 min-w-0 pr-2">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-semibold text-xs text-[#1A1A1A] dark:text-[#E5E5E5]">
                                        {model.displayName || model.name}
                                      </span>
                                      {isFree && (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-full font-bold">
                                          {model.badge === 'Free Endpoint' ? 'FREE ENDPOINT' : 'FREE'}
                                        </span>
                                      )}
                                      {!isFree && model.badge && (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-[#EFECE6] dark:bg-[#2A2A2A] text-[#D97757] rounded-full font-medium">
                                          {model.badge}
                                        </span>
                                      )}
                                      {isUnavailable && (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-full font-medium">
                                          Key needed / Offline
                                        </span>
                                      )}
                                    </div>

                                    {/* Capabilities & Metadata Pills */}
                                    <div className="flex gap-1 flex-wrap pt-0.5 items-center">
                                      {contextWindowStr && (
                                        <span className="text-[9px] text-[#6B6B6B] dark:text-[#9E9E9E] bg-[#EFECE6] dark:bg-[#2A2A2A] px-1.5 rounded font-mono">
                                          {contextWindowStr}
                                        </span>
                                      )}
                                      {prov.type === 'local' && (
                                        <span className="text-[9px] text-[#A86A4A] bg-[#A86A4A]/10 px-1.5 rounded font-medium">
                                          🏠 Local
                                        </span>
                                      )}
                                      {hasTools && (
                                        <span className="text-[9px] text-blue-600 dark:text-blue-400 bg-blue-500/10 px-1.5 rounded font-medium">
                                          ● Tools
                                        </span>
                                      )}
                                      {hasThinking && (
                                        <span className="text-[9px] text-purple-600 dark:text-purple-400 bg-purple-500/10 px-1.5 rounded font-medium">
                                          ● Reasoning
                                        </span>
                                      )}
                                      {hasVision && (
                                        <span className="text-[9px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 rounded font-medium">
                                          ● Vision
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  {isSelected && <Check className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Tab 2: Effort Selector */}
            {activeTab === 'effort' && isReasoningConfigurable && (
              <div className="space-y-1.5 py-1">
                {(['low', 'medium', 'high'] as ReasoningEffort[]).map((effortKey) => {
                  const isEffortSelected = selectedEffort === effortKey;
                  const item = effortLabels[effortKey] || { title: effortKey, desc: 'Reasoning effort level' };
                  return (
                    <button
                      key={effortKey}
                      type="button"
                      onClick={() => {
                        setSelectedEffort(effortKey);
                        setIsOpen(false);
                      }}
                      className={cn(
                        'w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-all cursor-pointer',
                        isEffortSelected
                          ? 'bg-[#D97757]/10 border border-[#D97757]/30 text-[#D97757]'
                          : 'hover:bg-[#F7F6F3] dark:hover:bg-[#242424] text-[#1A1A1A] dark:text-[#E5E5E5] border border-transparent'
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="p-1.5 rounded-lg bg-[#EFECE6] dark:bg-[#2A2A2A] text-[#D97757] mt-0.5">
                          {effortKey === 'low' ? (
                            <Zap className="w-3.5 h-3.5" />
                          ) : effortKey === 'medium' ? (
                            <Sliders className="w-3.5 h-3.5" />
                          ) : (
                            <Brain className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <div>
                          <span className="font-semibold text-xs text-[#1A1A1A] dark:text-[#E5E5E5] block">
                            {item.title}
                          </span>
                          <span className="text-[10px] text-[#6B6B6B] dark:text-[#9E9E9E] block mt-0.5">
                            {item.desc}
                          </span>
                        </div>
                      </div>
                      {isEffortSelected && <Check className="w-4 h-4 text-[#D97757] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
