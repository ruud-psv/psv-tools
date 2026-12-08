import type { Destination, DestinationType, Transport } from "../types";
import { botTransport } from "./bot";
import { workflowWebhook } from "./workflow-webhook";

export type TransportFor = (destination: Destination) => Transport;

export function standaardTransports(): TransportFor {
  const perType: Record<DestinationType, Transport> = {
    workflow_webhook: workflowWebhook(),
    bot_conversation: botTransport(),
  };
  return (d) => perType[d.type];
}
