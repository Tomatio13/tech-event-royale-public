"use client";

import type { AssistantMessage } from "@openuidev/react-headless";
import {
  openAIAdapter,
  openAIMessageFormat,
} from "@openuidev/react-headless";
import { FullScreen } from "@openuidev/react-ui";
import { AppNav } from "@/components/AppNav";
import { ResilientAssistantMessage } from "@/components/ResilientAssistantMessage";
import { techEventLibrary } from "@/lib/library";
import { useHeaderAvatarUrl } from "@/lib/useSessionAvatar";

const welcomeMessage = {
  title: "Tech Event Royale Chat",
  description:
    "connpass イベントの比較、ランキング、参加者数の傾向分析を chat で試せます。",
};

const conversationStarters = {
  variant: "short" as const,
  options: [
    {
      displayText: "AI イベント比較",
      prompt: "今月の AI イベントで勢いがあるものを比較して",
    },
    {
      displayText: "Google 主催",
      prompt: "今月のGoogle主催イベントを表示して",
    },
    {
      displayText: "Findy 主催",
      prompt: "今月のFindy主催イベントを表示して",
    },
    {
      displayText: "Google 日本支社",
      prompt: "Google日本支社の地図を表示して",
    },
    {
      displayText: "イベント×天気",
      prompt: "来月の東京のイベントを天気と一緒に地図で見せて",
    },
    {
      displayText: "最近更新順",
      prompt: "最近更新された注目イベントを表でまとめて",
    },
    {
      displayText: "参加者グラフ",
      prompt: "今月の注目イベントの参加者数をグラフで比較して",
    },
  ],
};

export function ChatShell() {
  const logoUrl = useHeaderAvatarUrl();

  return (
    <main className="h-screen bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.96),_rgba(241,245,249,0.94)_38%,_rgba(226,232,240,0.92)_100%)]">
      <AppNav active="chat" placement="chat" />
      <FullScreen
        apiUrl="/api/chat"
        threadApiUrl="/api/threads"
        streamProtocol={openAIAdapter()}
        messageFormat={openAIMessageFormat}
        componentLibrary={techEventLibrary}
        assistantMessage={({ message }: { message: AssistantMessage }) => (
          <ResilientAssistantMessage
            message={message}
            library={techEventLibrary}
          />
        )}
        logoUrl={logoUrl}
        agentName="Tech Event Royale"
        welcomeMessage={welcomeMessage}
        conversationStarters={conversationStarters}
      />
    </main>
  );
}
