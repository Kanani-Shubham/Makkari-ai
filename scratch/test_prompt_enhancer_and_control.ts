import { PromptEnhancer } from '../lib/ai/enhancer/prompt-enhancer';
import { ControlIntentDetector } from '../lib/ai/voice/control-intent';
import { ModelCapabilitiesRegistry } from '../lib/ai/providers/capabilities';

async function runPromptAndControlTestSuite() {
  console.log('===============================================================');
  console.log('SUITE 2: PROMPT ENHANCER, CONTROL INTENT & CAPABILITIES');
  console.log('===============================================================\n');

  // Test 2.1: Prompt Enhancer Task Classification & Context Ingestion
  console.log('Test 2.1: Prompt Enhancer Task Directives');
  const codePrompt = PromptEnhancer.enhance('Create a responsive Next.js navigation header with dark mode');
  const researchPrompt = PromptEnhancer.enhance('Research the performance differences between Next.js Turbopack and Webpack');
  const greetingPrompt = PromptEnhancer.enhance('Hello!');

  if (!codePrompt.isEnhanced || codePrompt.taskType !== 'coding') {
    throw new Error('Test 2.1 Failed: Coding prompt was not properly enhanced');
  }
  if (!researchPrompt.isEnhanced || researchPrompt.taskType !== 'research') {
    throw new Error('Test 2.1 Failed: Research prompt was not properly enhanced');
  }
  if (greetingPrompt.isEnhanced || greetingPrompt.taskType !== 'general') {
    throw new Error('Test 2.1 Failed: Trivial greeting was not bypassed');
  }
  console.log('✓ Test 2.1 Passed: Prompt Enhancer task classification & bypass verified.');

  // Test 2.2: Control Intent Detector
  console.log('\nTest 2.2: Control Intent Detector Accuracy');
  const pauseTest = ControlIntentDetector.detect('Hold on');
  const stopTest = ControlIntentDetector.detect('Cancel that');
  const repeatTest = ControlIntentDetector.detect('Say that again please');
  const continueTest = ControlIntentDetector.detect('Please continue');
  const nonControl = ControlIntentDetector.detect('How do I build an AI agent?');

  if (pauseTest.action !== 'PAUSE' || stopTest.action !== 'CANCEL') {
    throw new Error('Test 2.2 Failed: Pause or Stop command failed');
  }
  if (repeatTest.action !== 'REPEAT' || continueTest.action !== 'CONTINUE') {
    throw new Error('Test 2.2 Failed: Repeat or Continue command failed');
  }
  if (nonControl.isControl) {
    throw new Error('Test 2.2 Failed: Standard prompt was falsely flagged as control command');
  }
  console.log('✓ Test 2.2 Passed: Control command detection verified.');

  // Test 2.3: Fine-Grained Model Capabilities Registry
  console.log('\nTest 2.3: Model Capabilities Metadata');
  const geminiMeta = ModelCapabilitiesRegistry.getCapabilities('gemini', 'gemini-2.5-flash');
  const puterMeta = ModelCapabilitiesRegistry.getCapabilities('puter', 'flux-2-pro');
  const ollamaMeta = ModelCapabilitiesRegistry.getCapabilities('ollama', 'llama3.2');

  if (!geminiMeta.realtimeAudio || !geminiMeta.tools || !geminiMeta.vision) {
    throw new Error('Test 2.3 Failed: Gemini capability metadata incorrect');
  }
  if (puterMeta.streaming || !puterMeta.vision) {
    throw new Error('Test 2.3 Failed: Puter image capability metadata incorrect');
  }
  if (!ollamaMeta.tools) {
    throw new Error('Test 2.3 Failed: Ollama capability metadata incorrect');
  }
  console.log('✓ Test 2.3 Passed: Fine-grained model capabilities metadata verified.');

  console.log('\n===============================================================');
  console.log('SUITE 2 PASSED SUCCESSFULLY ✅');
  console.log('===============================================================');
}

runPromptAndControlTestSuite().catch((err) => {
  console.error('Suite 2 Failed:', err);
  process.exit(1);
});
