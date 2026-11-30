import 'fake-indexeddb/auto';

import {deleteRecord, getRecord, putRecord, takeRecord} from '../src/local-store';

const database = 'test-local-store';
const work = {id: 'a-uuid', title: 'My Project', data: new Blob(['sb3 bytes'])};

afterEach(async () => {
    await deleteRecord(database, 'work');
});

test('get returns null when nothing is kept', async () => {
    expect(await getRecord(database, 'work')).toBeNull();
});

// fake-indexeddb's copy of jsdom's Blob isn't a Blob, so only a real browser checks that the data survives.
test('a record put is got back, and stays', async () => {
    await putRecord(database, 'work', work);

    const kept = await getRecord<typeof work>(database, 'work');
    expect(kept).toMatchObject({id: 'a-uuid', title: 'My Project'});
    expect(await getRecord(database, 'work')).not.toBeNull();
});

test('a later put replaces the record', async () => {
    await putRecord(database, 'work', work);
    await putRecord(database, 'work', {...work, title: 'Renamed'});

    expect(await getRecord(database, 'work')).toMatchObject({title: 'Renamed'});
});

test('take returns the record once, then null', async () => {
    await putRecord(database, 'work', work);

    expect(await takeRecord(database, 'work')).toMatchObject({id: 'a-uuid'});
    expect(await takeRecord(database, 'work')).toBeNull();
});

test('delete removes the record', async () => {
    await putRecord(database, 'work', work);
    await deleteRecord(database, 'work');

    expect(await getRecord(database, 'work')).toBeNull();
});
