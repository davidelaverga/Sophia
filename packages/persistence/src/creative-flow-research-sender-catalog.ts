// PostgreSQL catalog identity of the additive 0212 Research sender turn check.
export const RESEARCH_SENDER_TURN_SIGNATURE = 'sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb)'
export const RESEARCH_SENDER_TURN_DEFINITION_MD5 = '8968e36304988542585490e23f225d4e'
export const RESEARCH_SENDER_TURN_DEFINITION_SHA256 = 'b9c06cb3e59c148b0ae3f9ebd3edfaf6ad01a6c2e1189bd20dd5a98333901146'

// Include wrong signatures and renamed copies in the footprint so partial installations hold.
export const RESEARCH_SENDER_TURN_ROUTINE = `(p.proname='check_creative_flow_research_sender_turn'
  OR pg_catalog.md5(p.prosrc)='5544b55786448d8c2600b23cf6bc6252')`
export const RESEARCH_SENDER_TURN_PRESENT = `EXISTS (
  SELECT FROM pg_catalog.pg_proc p WHERE p.pronamespace=pg_catalog.to_regnamespace('sophia')
    AND ${RESEARCH_SENDER_TURN_ROUTINE}
)`
