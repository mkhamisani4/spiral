import { IMessageSDK } from "@photon-ai/imessage-kit";

const sdk = new IMessageSDK();
console.log("Reading recent messages...");
const { messages: msgs, total } = await sdk.getMessages({ limit: 5 });
console.log(`Got ${total} messages`);
for (const m of msgs) {
  console.log(` - [isFromMe:${m.isFromMe}] ${m.sender}: "${m.text?.slice(0, 50)}"`);
}
await sdk.close();
