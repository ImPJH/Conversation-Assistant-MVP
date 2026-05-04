/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import SetupScreen from './components/SetupScreen';
import ChatScreen from './components/ChatScreen';
import { PersonaConfig } from './types';

export default function App() {
  const [config, setConfig] = useState<PersonaConfig | null>(null);

  if (!config) {
    return <SetupScreen onStart={setConfig} />;
  }

  return <ChatScreen config={config} onBack={() => setConfig(null)} />;
}
