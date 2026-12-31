import {
  BookOpenIcon,
  CodeBracketsIcon,
  HelpCircleIcon,
  LightbulbIcon,
} from './Icons.tsx';

interface EmptyStateProps {
  onSelectPrompt: (prompt: string) => void;
}

const SUGGESTIONS = [
  {
    id: 'explain',
    title: 'Explain something',
    desc: 'Break down how offline-first AI workspaces store data locally.',
    prompt: 'Explain how an offline-first AI workspace stores conversations and runs locally on iPad.',
    icon: <HelpCircleIcon />,
  },
  {
    id: 'code',
    title: 'Write code',
    desc: 'Draft a clean, dependency-free JavaScript utility function.',
    prompt: 'Write a clean JavaScript debounce function with comments and an example.',
    icon: <CodeBracketsIcon />,
  },
  {
    id: 'brainstorm',
    title: 'Brainstorm ideas',
    desc: 'Explore practical ways to use a private on-device assistant.',
    prompt: 'Brainstorm 3 practical workflows for a private, offline AI assistant on iPad.',
    icon: <LightbulbIcon />,
  },
  {
    id: 'learn',
    title: 'Help me learn',
    desc: 'Create a simple 3-step study framework for a new topic.',
    prompt: 'Help me learn a new technical topic using a structured 3-step study framework.',
    icon: <BookOpenIcon />,
  },
];

export function EmptyState({ onSelectPrompt }: EmptyStateProps) {
  return (
    <section id="emptyChatScreen" className="empty-chat" aria-label="Welcome">
      <div className="empty-chat-hero">
        <h1 className="empty-chat-heading">What can I help you with?</h1>
        <p className="empty-chat-subtitle">Your personal AI workspace. Private by design.</p>
      </div>
      <div id="suggestionGrid" className="suggestion-grid">
        {SUGGESTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="suggestion-card"
            onClick={() => onSelectPrompt(item.prompt)}
          >
            <span className="suggestion-card-icon" aria-hidden="true">
              {item.icon}
            </span>
            <span className="suggestion-card-title">{item.title}</span>
            <span className="suggestion-card-desc">{item.desc}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
