import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, Heading, Inline, Lozenge, ProgressBar, SectionMessage,
  Spinner, Stack, Text, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const VERDICT = {
  READY: { label: 'Ready', appearance: 'success' },
  ALMOST: { label: 'Almost', appearance: 'inprogress' },
  NOT_READY: { label: 'Not ready', appearance: 'removed' },
};
const card = xcss({ padding: 'space.150' });

function Stat({ label, value }) {
  return (
    <Box xcss={card}>
      <Stack space="space.050">
        <Text size="small">{label}</Text>
        <Heading size="large">{String(value ?? '–')}</Heading>
      </Stack>
    </Box>
  );
}

function Bar({ label, count, total, appearance }) {
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={appearance}>{label}</Lozenge>
        <Text>{`${count} of ${total}`}</Text>
      </Inline>
      <ProgressBar value={total ? count / total : 0} appearance={appearance === 'success' ? 'success' : 'default'} ariaLabel={`${label}: ${count} of ${total}`} />
    </Stack>
  );
}

const SCOPES = [['open', 'All open'], ['current-sprint', 'Current sprint'], ['to-do', 'To do']];

function Backlog() {
  const [state, setState] = useState({ loading: true });
  const [scope, setScope] = useState('open');
  const load = async (s) => {
    setState({ loading: true });
    const res = await invoke('scanProject', { scope: s });
    setState(res && res.ok ? { data: res.data } : { error: (res && res.error) || 'Unexpected error.' });
  };
  useEffect(() => { load('open'); }, []);

  return (
    <Stack space="space.200">
      <ButtonGroup>
        {SCOPES.map(([s, label]) => (
          <Button key={s} appearance={s === scope ? 'primary' : 'default'} onClick={() => { setScope(s); load(s); }}>{label}</Button>
        ))}
      </ButtonGroup>
      {state.loading && <Spinner label="Scanning backlog" />}
      {state.error && <SectionMessage appearance="error"><Text>{state.error}</Text></SectionMessage>}
      {state.data && <BacklogResult d={state.data} />}
    </Stack>
  );
}

function BacklogResult({ d }) {
  const count = (v) => d.issues.filter((i) => i.verdict === v).length;
  const head = { cells: [
    { key: 'key', content: 'Issue', isSortable: true },
    { key: 'summary', content: 'Summary' },
    { key: 'score', content: 'Score', isSortable: true },
    { key: 'verdict', content: 'Verdict' },
    { key: 'gap', content: 'Biggest gap' },
  ] };
  const rows = d.issues.map((i) => ({
    key: i.key,
    cells: [
      { key: i.key, content: i.key },
      { key: `s-${i.key}`, content: i.summary },
      { key: i.score, content: String(i.score) },
      { key: `v-${i.key}`, content: <Lozenge appearance={VERDICT[i.verdict].appearance}>{VERDICT[i.verdict].label}</Lozenge> },
      { key: `g-${i.key}`, content: i.topGap || '—' },
    ],
  }));
  return (
    <Stack space="space.200">
      <Inline space="space.300" shouldWrap>
        <Stat label="Issues scanned" value={d.scanned} />
        <Stat label="Ready" value={d.ready} />
        <Stat label="Need work" value={d.notReady} />
        <Stat label="Average score" value={d.averageScore} />
      </Inline>
      <Stack space="space.100">
        <Bar label="Ready" count={count('READY')} total={d.scanned} appearance="success" />
        <Bar label="Almost" count={count('ALMOST')} total={d.scanned} appearance="inprogress" />
        <Bar label="Not ready" count={count('NOT_READY')} total={d.scanned} appearance="removed" />
      </Stack>
      <DynamicTable head={head} rows={rows} rowsPerPage={15} emptyView={<Text>No open issues in this scope.</Text>} />
    </Stack>
  );
}

function Stepper({ label, value, step, min, max, onChange }) {
  const clamp = (v) => Math.max(min, Math.min(max, v));
  return (
    <Inline space="space.100" alignBlock="center">
      <Text>{`${label}: ${value}`}</Text>
      <Button spacing="compact" onClick={() => onChange(clamp(value - step))}>{`-${step}`}</Button>
      <Button spacing="compact" onClick={() => onChange(clamp(value + step))}>{`+${step}`}</Button>
    </Inline>
  );
}

function Settings() {
  const [state, setState] = useState({ loading: true });
  const [cfg, setCfg] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    invoke('getConfig').then((res) => {
      if (res && res.ok) { setCfg(res.data.config); setState({ meta: res.data.meta }); } else setState({ error: (res && res.error) || 'Unexpected error.' });
    });
  }, []);
  if (state.error) return <SectionMessage appearance="error"><Text>{state.error}</Text></SectionMessage>;
  // The two state updates above are not always batched, so wait for both.
  if (state.loading || !cfg || !state.meta) return <Spinner label="Loading settings" />;

  const setRule = (id, patch) => setCfg({ ...cfg, rules: { ...cfg.rules, [id]: { ...cfg.rules[id], ...patch } } });
  const save = async () => {
    const res = await invoke('saveConfig', { config: cfg });
    if (res && res.ok) { setCfg(res.data); setMsg({ appearance: 'success', text: 'Definition of Ready saved.' }); } else setMsg({ appearance: 'error', text: (res && res.error) || 'Save failed.' });
  };
  const reset = async () => {
    const res = await invoke('resetConfig');
    if (res && res.ok) { setCfg(res.data); setMsg({ appearance: 'information', text: 'Reset to defaults.' }); } else setMsg({ appearance: 'error', text: (res && res.error) || 'Reset failed.' });
  };

  return (
    <Stack space="space.200">
      <Text>These rules decide when an issue is ready for a person or an AI coding agent. Weights are relative. Gate rules block Ready whatever the score. Only project admins can save.</Text>
      {msg && <SectionMessage appearance={msg.appearance}><Text>{msg.text}</Text></SectionMessage>}
      <Box xcss={card}>
        <Stack space="space.100">
          <Stepper label="Ready threshold" value={cfg.threshold} step={5} min={0} max={100} onChange={(v) => setCfg({ ...cfg, threshold: v })} />
          <Text>{`Label added when an issue is marked ready: ${cfg.readyLabel}`}</Text>
        </Stack>
      </Box>
      {Object.entries(cfg.rules).map(([id, rule]) => (
        <Box key={id} xcss={card}>
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center">
              <Heading size="xsmall">{(state.meta[id] && state.meta[id].title) || id}</Heading>
              <Lozenge appearance={rule.enabled ? 'success' : 'default'}>{rule.enabled ? 'On' : 'Off'}</Lozenge>
              {rule.gate && rule.enabled ? <Lozenge appearance="moved">Gate</Lozenge> : null}
            </Inline>
            <Text size="small">{(state.meta[id] && state.meta[id].fix) || ''}</Text>
            <Inline space="space.200" alignBlock="center" shouldWrap>
              <Button onClick={() => setRule(id, { enabled: !rule.enabled })}>{rule.enabled ? 'Turn off' : 'Turn on'}</Button>
              {typeof rule.gate === 'boolean' ? <Button onClick={() => setRule(id, { gate: !rule.gate })}>{rule.gate ? 'Make soft' : 'Make gate'}</Button> : null}
              <Stepper label="Weight" value={rule.weight} step={5} min={0} max={100} onChange={(v) => setRule(id, { weight: v })} />
              {typeof rule.minWords === 'number' ? <Stepper label="Min words" value={rule.minWords} step={5} min={0} max={500} onChange={(v) => setRule(id, { minWords: v })} /> : null}
              {typeof rule.minItems === 'number' ? <Stepper label="Min criteria" value={rule.minItems} step={1} min={1} max={20} onChange={(v) => setRule(id, { minItems: v })} /> : null}
              {typeof rule.maxPoints === 'number' ? <Stepper label="Max points" value={rule.maxPoints} step={1} min={1} max={100} onChange={(v) => setRule(id, { maxPoints: v })} /> : null}
            </Inline>
          </Stack>
        </Box>
      ))}
      <ButtonGroup>
        <Button appearance="primary" onClick={save}>Save</Button>
        <Button onClick={reset}>Reset to defaults</Button>
      </ButtonGroup>
    </Stack>
  );
}

function App() {
  const [view, setView] = useState('backlog');
  return (
    <Stack space="space.200">
      <Text>Is the backlog ready for your team, and for the AI agents working with it?</Text>
      <ButtonGroup>
        <Button appearance={view === 'backlog' ? 'primary' : 'subtle'} onClick={() => setView('backlog')}>Backlog readiness</Button>
        <Button appearance={view === 'settings' ? 'primary' : 'subtle'} onClick={() => setView('settings')}>Definition of Ready</Button>
      </ButtonGroup>
      {view === 'backlog' ? <Backlog /> : <Settings />}
    </Stack>
  );
}

ForgeReconciler.render(<App />);
