import { ManualQuotaProvider } from "./providers/manual-provider.js";
import { WorkWindowService } from "./service.js";

process.env.WORK_WINDOW_QUOTA_PERCENT ??= "58";
const service = new WorkWindowService(new ManualQuotaProvider());
const output = await service.status(process.cwd(), 60, "long");
console.log(JSON.stringify(output, null, 2));
