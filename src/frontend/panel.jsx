import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, CodeBlock, Heading, Inline, Lozenge, Modal, ModalBody,
  ModalFooter, ModalHeader, ModalTitle, ModalTransition, ProgressBar, SectionMessage,
  Spinner, Stack, Text, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const VERDICT = {
  READY: { label: 'Ready', appearance: 'success', bar: 'success' },
  ALMOST: { label: 'Almost ready', appearance: 'inprogress', bar: 'default' },
  NOT_READY: { label: 'Not ready', appearance: 'removed', bar: 'default' },
};

const rowStyle = xcss({ paddingBlock: 'space.050' });

function CheckRow({ check }) {
  return (
    <Box xcss={rowStyle}>
      <Stack space="space.025">
        <Inline space="space.100" alignBlock="center">
          <Text>{check.passed ? '✅' : '⚠️'}</Text>
          <Text weight="semibold">{check.title}</Text>
          <Text color="color.text.subtlest">{`${check.points}/${check.maxPoints}`}</Text>
        </Inline>
        <Text size="small">{check.detail}</Text>
        {check.fix && <Text size="small" color="color.text.subtle">{`How to fix: ${check.fix}`}</Text>}
      </Stack>
    </Box>
  );
}

function App() {
  const [state, setState] = useState({ loading: true });
  const [brief, setBrief] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = async () => {
    setState({ loading: true });
    const res = await invoke('checkIssue');
    setState(res.ok ? { loading: false, data: res.data } : { loading: false, error: res.error });
  };

  useEffect(() => { load(); }, []);

  const openBrief = async () => {
    setBusy(true);
    const res = await invoke('agentBrief');
    setBusy(false);
    if (res.ok) setBrief(res.data.brief); else setNotice({ appearance: 'error', text: res.error });
  };

  const markReady = async () => {
    setBusy(true);
    const res = await invoke('markReady');
    setBusy(false);
    if (!res.ok) { setNotice({ appearance: 'error', text: res.error }); return; }
    setNotice({ appearance: res.data.marked ? 'success' : 'warning', text: res.data.message });
  };

  if (state.loading) return <Spinner label="Checking readiness" />;
  if (state.error) return <SectionMessage appearance="error" title="ReadyCheck could not check this issue"><Text>{state.error}</Text></SectionMessage>;

  const d = state.data;
  const v = VERDICT[d.verdict];
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Heading size="small">{`Readiness ${d.score}/100`}</Heading>
        <Lozenge appearance={v.appearance} isBold>{v.label}</Lozenge>
      </Inline>
      <ProgressBar value={d.score / 100} appearance={v.bar} ariaLabel={`Readiness score ${d.score} of 100`} />
      <Text size="small" color="color.text.subtlest">{`Team threshold: ${d.threshold}. Same result for people, Rovo and AI coding agents.`}</Text>
      {notice && <SectionMessage appearance={notice.appearance}><Text>{notice.text}</Text></SectionMessage>}
      {d.gaps.length > 0 && <Heading size="xsmall">{`What to fix (${d.gaps.length})`}</Heading>}
      {d.gaps.map((c) => <CheckRow key={c.id} check={c} />)}
      {d.checks.filter((c) => c.passed).length > 0 && <Heading size="xsmall">Passing</Heading>}
      {d.checks.filter((c) => c.passed).map((c) => <CheckRow key={c.id} check={c} />)}
      <ButtonGroup>
        <Button onClick={load} isDisabled={busy}>Re-check</Button>
        <Button onClick={openBrief} isDisabled={busy}>Agent brief</Button>
        <Button appearance="primary" onClick={markReady} isDisabled={busy || d.verdict !== 'READY'}>Mark agent-ready</Button>
      </ButtonGroup>
      <ModalTransition>
        {brief && (
          <Modal onClose={() => setBrief(null)} width="large">
            <ModalHeader><ModalTitle>Agent brief</ModalTitle></ModalHeader>
            <ModalBody>
              <Stack space="space.100">
                <Text>This is exactly what AI coding agents receive from the ReadyCheck MCP tool get-agent-brief.</Text>
                <CodeBlock language="markdown" text={brief} shouldWrapLongLines />
              </Stack>
            </ModalBody>
            <ModalFooter><Button appearance="primary" onClick={() => setBrief(null)}>Close</Button></ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
