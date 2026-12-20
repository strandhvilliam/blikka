export type RenderedEmail = {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
};

export const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const renderLayout = (options: {
  readonly preview: string;
  readonly eyebrow: string;
  readonly heading: string;
  readonly bodyHtml: string;
  readonly footerNote: string;
  readonly organizationAvatarUrl?: string | null | undefined;
  readonly organizationName?: string | undefined;
}): string => {
  const avatarHtml = options.organizationAvatarUrl
    ? `<td style="padding:0 12px 18px 0;vertical-align:top;width:44px;">
        <img src="${escapeHtml(options.organizationAvatarUrl)}" alt="${escapeHtml(options.organizationName ?? "")}" width="44" height="44" style="display:block;width:44px;height:44px;border-radius:10px;object-fit:cover;border:1px solid #e6e3dd;background-color:#faf9f7;" />
      </td>`
    : "";

  const headerHtml = options.organizationAvatarUrl
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
        <tr>
          ${avatarHtml}
          <td style="vertical-align:top;">
            <p style="margin:0 0 6px 0;font-size:11px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#736f67;">${escapeHtml(options.eyebrow)}</p>
            <h1 style="margin:0 0 18px 0;font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-0.02em;color:#151515;">${escapeHtml(options.heading)}</h1>
          </td>
        </tr>
      </table>`
    : `<p style="margin:0 0 8px 0;font-size:11px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#736f67;">${escapeHtml(options.eyebrow)}</p>
      <h1 style="margin:0 0 18px 0;font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-0.02em;color:#151515;">${escapeHtml(options.heading)}</h1>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(options.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#151515;-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preview)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f6f5f2;padding:36px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;background-color:#ffffff;border:1px solid #e6e3dd;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px 0 32px;">
                <p style="margin:0 0 18px 0;font-size:13px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#151515;">Blikka</p>
                ${headerHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 28px 32px;font-size:15px;line-height:1.6;color:#3d3b36;">
                ${options.bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px;border-top:1px solid #efede8;background-color:#faf9f7;font-size:12px;line-height:1.5;color:#736f67;">
                ${escapeHtml(options.footerNote)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
};

const renderButton = (href: string, label: string): string =>
  `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
    <tr>
      <td style="border-radius:999px;background-color:#151515;">
        <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(label)}</a>
      </td>
    </tr>
  </table>`;

export const otpEmail = (options: {
  readonly otp: string;
  readonly expiryMinutes?: number | undefined;
}): RenderedEmail => {
  const expiryMinutes = options.expiryMinutes ?? 5;
  const escapedOtp = escapeHtml(options.otp);

  const html = renderLayout({
    preview: `Your Blikka sign-in code is ${options.otp}.`,
    eyebrow: "Sign in",
    heading: "Your verification code",
    bodyHtml: `
      <p style="margin:0 0 18px 0;">Enter this code in Blikka to finish signing in:</p>
      <div style="margin:0 0 20px 0;padding:18px 24px;border-radius:10px;background-color:#f6f5f2;border:1px solid #e6e3dd;text-align:center;">
        <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:0.24em;color:#151515;">${escapedOtp}</span>
      </div>
      <p style="margin:0 0 10px 0;font-size:14px;color:#5c5952;">This code expires in ${expiryMinutes} minutes.</p>
      <p style="margin:0;font-size:14px;color:#5c5952;">If you did not request this code, you can ignore this email.</p>
    `,
    footerNote: "Sent by Blikka. Do not share this code with anyone.",
  });

  const text = [
    `Your Blikka sign-in code is: ${options.otp}`,
    "",
    `This code expires in ${expiryMinutes} minutes.`,
    "If you did not request this code, you can ignore this email.",
  ].join("\n");

  return {
    subject: `Your Blikka sign-in code: ${options.otp}`,
    html,
    text,
  };
};

export const organizationInvitationEmail = (options: {
  readonly organizationName: string;
  readonly organizationAvatarUrl?: string | null | undefined;
  readonly inviterName: string;
  readonly inviterEmail: string;
  readonly invitedEmail: string;
  readonly loginUrl: string;
}): RenderedEmail => {
  const inviter = options.inviterName.trim() || options.inviterEmail;

  const html = renderLayout({
    preview: `${inviter} invited you to join ${options.organizationName} on Blikka.`,
    eyebrow: "Organization invitation",
    heading: `Join ${options.organizationName}`,
    organizationAvatarUrl: options.organizationAvatarUrl,
    organizationName: options.organizationName,
    bodyHtml: `
      <p style="margin:0 0 16px 0;">${escapeHtml(inviter)} invited you to join <strong>${escapeHtml(options.organizationName)}</strong> as an admin on Blikka.</p>
      <p style="margin:0 0 4px 0;">Sign in using <strong>${escapeHtml(options.invitedEmail)}</strong> to view and accept the invitation. Signing in with a different email address will not show it.</p>
      ${renderButton(options.loginUrl, "Sign in to Blikka")}
      <p style="margin:0 0 8px 0;font-size:13px;color:#5c5952;">Or open this link in your browser:<br /><a href="${escapeHtml(options.loginUrl)}" style="color:#151515;word-break:break-all;">${escapeHtml(options.loginUrl)}</a></p>
      <p style="margin:14px 0 0 0;font-size:13px;color:#736f67;">This invitation expires in 7 days.</p>
    `,
    footerNote: `Sent by Blikka on behalf of ${options.organizationName}.`,
  });

  const text = [
    `${inviter} invited you to join ${options.organizationName} as an admin on Blikka.`,
    "",
    `Sign in with ${options.invitedEmail} to view and accept the invitation (signing in with another address will not show it):`,
    options.loginUrl,
    "",
    "This invitation expires in 7 days.",
  ].join("\n");

  return {
    subject: `You're invited to ${options.organizationName} on Blikka`,
    html,
    text,
  };
};

export const jurorInvitationEmail = (options: {
  readonly jurorName: string;
  readonly competitionName: string;
  readonly organizationName?: string | undefined;
  readonly organizationAvatarUrl?: string | null | undefined;
  readonly roundNames: ReadonlyArray<string>;
  readonly judgeUrl: string;
  readonly renewed: boolean;
}): RenderedEmail => {
  const roundsListHtml =
    options.roundNames.length > 0
      ? `<div style="margin:18px 0;padding:14px 18px;border-radius:10px;background-color:#f6f5f2;border:1px solid #e6e3dd;">
          <p style="margin:0 0 8px 0;font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#736f67;">Assigned rounds</p>
          <ul style="margin:0;padding:0 0 0 18px;font-size:14px;color:#151515;">
            ${options.roundNames.map((name) => `<li style="margin:2px 0;">${escapeHtml(name)}</li>`).join("")}
          </ul>
        </div>`
      : "";

  const intro = options.renewed
    ? `Here is your new personal judging link for <strong>${escapeHtml(options.competitionName)}</strong>. Your previous link is no longer active.`
    : `You have been invited to judge <strong>${escapeHtml(options.competitionName)}</strong> on Blikka.`;

  const introText = options.renewed
    ? `Here is your new personal judging link for ${options.competitionName}. Your previous link is no longer active.`
    : `You have been invited to judge ${options.competitionName} on Blikka.`;

  const html = renderLayout({
    preview: options.renewed
      ? `Your new judging link for ${options.competitionName}.`
      : `You have been invited to judge ${options.competitionName}.`,
    eyebrow: "Jury invitation",
    heading: options.renewed ? `New link for ${options.competitionName}` : `Judge ${options.competitionName}`,
    organizationAvatarUrl: options.organizationAvatarUrl,
    organizationName: options.organizationName ?? options.competitionName,
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${escapeHtml(options.jurorName)},</p>
      <p style="margin:0 0 14px 0;">${intro}</p>
      ${roundsListHtml}
      <p style="margin:0 0 4px 0;">Every round assigned to you appears on this single link. Keep it private so no one else can edit your ballot.</p>
      ${renderButton(options.judgeUrl, "Open judging link")}
      <p style="margin:0;font-size:13px;color:#5c5952;">Or paste this link into your browser:<br /><a href="${escapeHtml(options.judgeUrl)}" style="color:#151515;word-break:break-all;">${escapeHtml(options.judgeUrl)}</a></p>
    `,
    footerNote: `Sent by Blikka for ${options.competitionName}.`,
  });

  const roundLines =
    options.roundNames.length > 0 ? ["", "Assigned rounds:", ...options.roundNames.map((name) => `- ${name}`)] : [];

  const text = [
    `Hello ${options.jurorName},`,
    "",
    introText,
    ...roundLines,
    "",
    "Open your personal judging link (keep it private):",
    options.judgeUrl,
  ].join("\n");

  return {
    subject: options.renewed
      ? `Your new judging link for ${options.competitionName}`
      : `You're invited to judge ${options.competitionName}`,
    html,
    text,
  };
};

export const participantGuestLinkEmail = (options: {
  readonly participantName: string;
  readonly reference?: string | undefined;
  readonly competitionName: string;
  readonly organizationName: string;
  readonly organizationAvatarUrl?: string | null | undefined;
  readonly guestUrl: string;
}): RenderedEmail => {
  const greetingName = options.participantName.trim();
  const greeting = greetingName ? `Hello ${greetingName},` : "Hello,";

  const referenceHtml = options.reference
    ? `<div style="margin:18px 0;padding:12px 16px;border-radius:10px;background-color:#f6f5f2;border:1px solid #e6e3dd;">
        <p style="margin:0;font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#736f67;">Participant number</p>
        <p style="margin:4px 0 0 0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:18px;font-weight:600;color:#151515;">${escapeHtml(options.reference)}</p>
      </div>`
    : "";

  const html = renderLayout({
    preview: `Open your entry for ${options.competitionName} on Blikka.`,
    eyebrow: "Your entry",
    heading: options.competitionName,
    organizationAvatarUrl: options.organizationAvatarUrl,
    organizationName: options.organizationName,
    bodyHtml: `
      <p style="margin:0 0 14px 0;">${escapeHtml(greeting)}</p>
      <p style="margin:0 0 14px 0;">Here is your personal link to open your entry for <strong>${escapeHtml(options.competitionName)}</strong> on Blikka. Any previous guest link is no longer active.</p>
      ${referenceHtml}
      <p style="margin:0 0 4px 0;">Keep this link private so no one else can upload or edit your photos.</p>
      ${renderButton(options.guestUrl, "Open your entry")}
      <p style="margin:0;font-size:13px;color:#5c5952;">Or paste this link into your browser:<br /><a href="${escapeHtml(options.guestUrl)}" style="color:#151515;word-break:break-all;">${escapeHtml(options.guestUrl)}</a></p>
    `,
    footerNote: `Sent by Blikka on behalf of ${options.organizationName}.`,
  });

  const referenceLines = options.reference ? ["", `Participant number: ${options.reference}`] : [];

  const text = [
    greeting,
    "",
    `Here is your personal link to open your entry for ${options.competitionName} on Blikka. Any previous guest link is no longer active.`,
    ...referenceLines,
    "",
    "Open your entry (keep this link private):",
    options.guestUrl,
  ].join("\n");

  return {
    subject: `Your link for ${options.competitionName}`,
    html,
    text,
  };
};
