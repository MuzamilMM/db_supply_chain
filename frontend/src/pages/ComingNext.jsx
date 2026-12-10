import { PageHead, Empty } from '../ui.jsx';
export default function ComingNext({ title, note }) {
  return (<><PageHead title={title} /><Empty>{note || 'This screen is built in the next step.'}</Empty></>);
}
