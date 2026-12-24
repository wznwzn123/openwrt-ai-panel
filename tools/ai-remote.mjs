// AI 对话的远程数据：思考强度的档位、哪家能上网搜和大约多少钱。改这里，再运行 node tools/ai-remote.mjs 写进 src/etc/remote.json，跟热补丁走，不用发版本。
// efs：[厂家, 模型名的正则（小写，POSIX 写法，不写 \d）, [档位…]]，从上往下第一条对上的算；档位只能是 off on low medium high xhigh max。
// 对不上的、格式不对的，路由器用自带的那份（src/mcp/50-aichat.uc 的 aic_effs）。选的时候照旧当场向厂家试一次。
// web：厂家: '约 ¥…/次' 或 false（先关掉）。能搜的厂家写死在 src/mcp/55-aiweb.uc，这里加不出新的；kimi2、glm2 是国际站
import fs from 'fs';
import { pathToFileURL } from 'url';
const G = ['off', 'low', 'medium', 'high', 'xhigh', 'max'];
export const AI_REMOTE = {
	efs: [
		['deepseek', '.', ['off', 'low', 'high', 'max']],
		['kimi', '^kimi-k([3-9]|[1-9][0-9])', ['low', 'high', 'max']],
		['kimi', '^kimi-k[0-2][.][56]([^0-9]|$)', ['off', 'on']],
		['glm', '^glm-(5[.]([2-9]|[1-9][0-9])|[6-9]|[1-9][0-9])', ['off', 'high', 'max']],
		['glm', '^glm-(4[.]([5-9]|[1-9][0-9])|5)', ['off', 'on']],
		['qwen', '^qwen([3-9]|-(plus|flash|turbo|max))', ['off', 'on']],
		['doubao', 'seed', ['off', 'low', 'medium', 'high']],
		['claude', '.', ['low', 'medium', 'high', 'xhigh', 'max']],
		['openai', '^(gpt-[5-9]|gpt-[1-9][0-9]|o[0-9])', G],
		['gpt', '^(gpt-[5-9]|gpt-[1-9][0-9]|o[0-9])', G],
		['gemini', '^gemini-2[.]5-flash', ['off', 'low', 'medium', 'high']],
		['gemini', '^gemini-', ['low', 'medium', 'high']],
	],
	web: { deepseek: '约 ¥0.005/次', kimi: '约 ¥0.01/次', kimi2: '约 $0.002/次', glm: '约 ¥0.01/次', glm2: '约 $0.01/次', claude: '约 $0.01/次 另计 token', openai: '约 $0.01/次 另计 token' },
};
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
	const R = 'src/etc/remote.json', j = JSON.parse(fs.readFileSync(R, 'utf8')); j.aic = AI_REMOTE;
	fs.writeFileSync(R, JSON.stringify(j, null, 1) + '\n'); console.log('写进 ' + R);
}
