<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>ExaEarn app waitlist</title>
</head>
<body style="margin:0;background:#080912;color:#f4f1f8;font-family:Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#080912;padding:32px 12px;">
        <tr><td align="center">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;border:1px solid #302c40;border-radius:16px;background:#10111b;">
                <tr><td style="padding:30px 30px 16px;">
                    <p style="margin:0;color:#e4c879;font-size:12px;font-weight:bold;letter-spacing:3px;">EXAEARN</p>
                    <h1 style="margin:28px 0 12px;font-size:28px;line-height:1.2;">You're on the list.</h1>
                    <p style="margin:0;color:#c1bdcc;font-size:15px;line-height:1.7;">Hi {{ $fullName }}, thanks for joining the ExaEarn app launch waitlist for <strong style="color:#f4d991;">{{ $platformLabel }}</strong>.</p>
                    <p style="margin:16px 0 0;color:#aaa6b5;font-size:14px;line-height:1.7;">Please confirm this email address to help us keep launch notifications accurate.</p>
                    <p style="margin:24px 0 8px;">
                        <a href="{{ $verificationUrl }}" style="display:inline-block;border-radius:8px;background:#d9bd79;padding:13px 18px;color:#14121a;font-size:14px;font-weight:bold;text-decoration:none;">Confirm email</a>
                    </p>
                    <p style="margin:24px 0 0;color:#aaa6b5;font-size:13px;line-height:1.7;">Joining the waitlist is not an app download and does not guarantee early access. We'll email you when the app is available for your selected platform. No launch date has been announced.</p>
                </td></tr>
                <tr><td style="padding:18px 30px 26px;border-top:1px solid #292735;">
                    <p style="margin:0;color:#898695;font-size:12px;line-height:1.7;">You requested app launch notifications. You can <a href="{{ $unsubscribeUrl }}" style="color:#d9bd79;">review or unsubscribe from these updates</a> at any time. We won't use this signup for marketing campaigns.</p>
                    <p style="margin:16px 0 0;color:#706e7b;font-size:11px;">ExaEarn · Digital assets involve risk.</p>
                </td></tr>
            </table>
        </td></tr>
    </table>
</body>
</html>
