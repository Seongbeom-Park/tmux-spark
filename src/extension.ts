import * as vscode from 'vscode';

import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

interface TmuxSession {
	id: string,
	attached: number,
	name: string,
}

async function tmuxListSessions(): Promise<TmuxSession[]> {
	try {
		const { stdout } = await execFileAsync('tmux', [
			'list-sessions',
			'-F',
			'#{session_id}:#{session_attached}:#{session_name}'
		]);

		return stdout.split('\n').filter(Boolean).map((line) => {
			const [id, attached, name] = line.split(':');
			return {
				id,
				attached: Number(attached),
				name,
			};
		});
	} catch (error: any) {
		const stderr: string = error.stderr ?? '';
		if (stderr.includes('no server running') || stderr.includes('no sessions')) {
			return [];
		}
		throw error;
	}
}

async function tmuxNewSession(session_name: string): Promise<TmuxSession> {
	const { stdout } = await execFileAsync('tmux', [
		'new-session',
		'-d',
		'-s',
		session_name,
		'-P',
		'-F',
		'#{session_id}:#{session_attached}:#{session_name}'
	]);

	const [id, attached, name] = stdout.trim().split(':');
	return {
		id,
		attached: Number(attached),
		name,
	};
}

async function tmuxKillSession(session_id: string): Promise<void> {
	await execFileAsync('tmux', [
		'kill-session',
		'-t',
		session_id,
	]);
}

export function activate(context: vscode.ExtensionContext) {
	const new_session = vscode.commands.registerCommand('tmux-spark.newSession', async () => {
		try {
			const name = await vscode.window.showInputBox({
				title: 'TMUX: New Session',
				prompt: 'Enter a session name',
				placeHolder: 'my_session',
				validateInput: (value: string) => {
					if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
						return 'Session name must start with a letter or underscore and contain only letters, digits, and underscores.';
					}
					return undefined;
				}
			});
			if (!name) {
				return;
			}
			const session = await tmuxNewSession(name);
			const terminal = vscode.window.createTerminal({
				name: session.name,
				shellPath: 'tmux',
				shellArgs: [
					'attach-session',
					'-t',
					session.id
				],
				iconPath: new vscode.ThemeIcon('terminal-tmux'),
			});
			terminal.show();
		} catch (error: any) {
			vscode.window.showErrorMessage(error.stderr || String(error));
		}
	});

	const attach_session = vscode.commands.registerCommand('tmux-spark.attachSession', async () => {
		try {
			const session_list = await tmuxListSessions();
			if (session_list.length === 0) {
				vscode.window.showInformationMessage('No tmux sessions found.');
				return;
			}
			const selected = await vscode.window.showQuickPick(session_list.map((session) => {
				return {
					label: session.name,
					description: '(' + session.attached + ' attached)',
					session_name: session.name,
					session_id: session.id,
				};
			}), {
				title: 'TMUX: Attach Session',
				placeHolder: 'Select a session to attach',
			});
			if (!selected) {
				return;
			}
			const terminal = vscode.window.createTerminal({
				name: selected.session_name,
				shellPath: 'tmux',
				shellArgs: [
					'attach-session',
					'-t',
					selected.session_id
				],
				iconPath: new vscode.ThemeIcon('terminal-tmux'),
			});
			terminal.show();
		} catch (error: any) {
			vscode.window.showErrorMessage(error.stderr || String(error));
		}
	});

	const kill_session = vscode.commands.registerCommand('tmux-spark.killSession', async () => {
		try {
			const session_list = await tmuxListSessions();
			if (session_list.length === 0) {
				vscode.window.showInformationMessage('No tmux sessions found.');
				return;
			}
			const selected = await vscode.window.showQuickPick(session_list.map((session) => {
				return {
					label: session.name,
					description: '(' + session.attached + ' attached)',
					session_name: session.name,
					session_id: session.id,
				};
			}), {
				title: 'TMUX: Kill Session',
				placeHolder: 'Select a session to delete',
			});
			if (!selected) {
				return;
			}
			const name = await vscode.window.showInputBox({
				title: 'TMUX: Kill Session',
				prompt: 'Type the session name "' + selected.session_name + '" to confirm deletion.',
			});
			if (name === selected.session_name) {
				await tmuxKillSession(selected.session_id);
			} else if (name !== undefined) {
				vscode.window.showErrorMessage('Deletion cancelled. Session name does not match.');
			}
		} catch (error: any) {
			vscode.window.showErrorMessage(error.stderr || String(error));
		}
	});

	context.subscriptions.push(new_session);
	context.subscriptions.push(attach_session);
	context.subscriptions.push(kill_session);
}

export function deactivate() {}
