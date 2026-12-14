# Key Enrollment and Recovery

The custody wallet lifecycle records pending, active and suspended states and emits audit events. Sensitive operations require dual approval.

Recovery actions include:

- Custody service outage
- Backend outage
- AWS IAM/KMS access failure
- Key disablement
- Database corruption
- Suspected key compromise
- Infrastructure disaster recovery

No automatic key deletion or destructive recovery is implemented. Address migration is required whenever a key is retired or rotated.
