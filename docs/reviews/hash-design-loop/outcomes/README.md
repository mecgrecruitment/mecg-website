# Private tally and final votes

## Running the room

The facilitator reviews an applicant before choosing **Open voting**. Only then do members see that ballot on their phones. The shared room shows turnout and quorum while voting is open.

The two authorized observers can open **Private tally** on an open ballot at `/member/hash`. An observer with facilitator access can also open it in the Hash room. Use a personal device. The dialog shows the current applicant, total votes, Yes share, the 60 percent threshold and the three counts. It checks for updates every two seconds while open. A failed read clears the counts. Closing the dialog or leaving the window stops the checks. The room also removes the dialog on seal, applicant change or stage change. The control is absent in projector view. Screen sharing can mirror anything visible on the device, so keep the projecting window separate.

After the facilitator seals the ballot, the room waits for **Reveal result**. An acceptance gets two bursts of foil and a check stamp. A rejection folds the envelope away and draws a line in the stamp. Earlier positive votes show the next stage. Both sequences support skip, local replay and reduced motion. **Record result** stays separate from revealing the vote. Final decisions reach applicants only after release.

## Observer setup

Apply the [migration](../../../../supabase/migrations/20261216020000_private_hash_tally.sql) before enabling the new app version. It binds at most two seats to existing active profile IDs using SHA-256 fingerprints of the two normalized university addresses. Each address must match exactly one active profile with an enabled sign-in identity from MECG’s production Clerk issuer. Legacy sign-ins are ignored. Display names play no part. Changing the email suspends access, and another account taking that address cannot inherit the seat.

Each private request checks the current Clerk identity, pinned profile, university address, active cohort membership, open stage, applicant eligibility and observer conflicts. A pinned Member can see counts during member voting stages. Only a pinned Board member or Owner can view counts in the application round. A pin never grants room controls. A seal or an existing decision ends access. Only counts and ballot identifiers leave the database through this endpoint. The shared room and member polling responses do not contain the private split.

A database administrator can check the bindings without printing addresses or profile IDs.

```sql
select seat, observer_id is not null as bound
from rush.hash_live_observers
order by seat;
```

If a seat is unbound, confirm the intended account has been provisioned, then resolve any ambiguous identity. The database owner can run `select rush.pin_hash_live_observers();` to fill empty seats. It leaves existing bindings intact. Use the transaction-local identities in [the observer tests](../../../../supabase/tests/hash_private_tally.sql) to verify both pins, ordinary accounts and legacy sign-ins without opening a real ballot.
