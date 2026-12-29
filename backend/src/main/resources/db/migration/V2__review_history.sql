alter table complaints add column review_version integer not null default 0;

create table review_events (
    complaint_id bigint not null references complaints(id),
    revision integer not null,
    reviewed_at timestamptz not null,
    actor varchar(254) not null references accounts(email),
    note text not null,
    previous_route jsonb,
    chosen_route jsonb not null,
    primary key (complaint_id, revision)
);
create index review_chronology on review_events (reviewed_at desc, complaint_id desc);

-- V1 kept the last human decision and the original prediction on the case.
update complaints set review_version=1 where reviewer is not null;
insert into review_events
select id, review_version, routed_at, reviewer, review_note, prediction->'route',
       jsonb_build_object('administration',administration,'service',service,'complaint_type',complaint_type)
from complaints where reviewer is not null;

-- Only a human decision changes reviewer. Store both routes in the same transaction.
create function record_review() returns trigger language plpgsql as $$
begin
    new.review_version := old.review_version + 1;
    insert into review_events
    values (new.id, new.review_version, new.routed_at, new.reviewer, new.review_note,
        case when old.status='ROUTED' then
            jsonb_build_object('administration',old.administration,'service',old.service,'complaint_type',old.complaint_type)
        else old.prediction->'route' end,
        jsonb_build_object('administration',new.administration,'service',new.service,'complaint_type',new.complaint_type));
    return new;
end;
$$;
create trigger review_audit before update of reviewer on complaints
for each row when (new.reviewer is not null) execute function record_review();
