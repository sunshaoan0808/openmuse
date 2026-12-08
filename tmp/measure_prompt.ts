/** 量一下剧本模式到底给每轮加了多少提示词。 */
import { loadAssistantContext } from "../apps/server/src/engine/assistant-context.ts";
import { zonesForNames } from "../packages/domain/src/story-zones.ts";

const service = { db: { get: async () => null, list: async () => [] } } as never;
const owner = "local-user";

const plain = await loadAssistantContext(service, owner, { storyMode: false });
const story = await loadAssistantContext(service, owner, {
  storyMode: true,
  zones: zonesForNames(["narrative", "status", "thoughts", "actions"]),
});

const kb = (s: string) => (new TextEncoder().encode(s).length / 1024).toFixed(1) + "KB";
console.log(`  普通模式 contextBlock: ${kb(plain.block)}`);
console.log(`  剧本模式 contextBlock: ${kb(story.block)}`);
console.log(`  剧本模式多出: ${kb(story.block.slice(0))} 中的分区部分`);
console.log(`  分区契约本身约: ${kb(story.block) }`);
