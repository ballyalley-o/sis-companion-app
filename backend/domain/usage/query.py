"""Mongo aggregation for posted requests, dispatched orders and legacy movements."""

def usage_pipeline(warehouse, lower, upper, period):
    match = {'warehouse_id': warehouse} if warehouse else {}
    fmt = '%Y-%m' if period == 'year' else '%Y-%m-%d'
    # Filter actual stock movements. Trips issue through request_take, never counted twice.
    pipeline = [
        {'$match': {**match, 'type': {'$in': ['request_take', 'request_return']}, '$or': [{'ref.type': {'$ne': 'request'}}, {'ref.id': {'$exists': False}}]}},
        {'$set': {'event_at': {'$convert': {'input': '$at', 'to': 'date', 'onError': None, 'onNull': None}}}},
        {'$match': {'event_at': {'$gte': lower, '$lt': upper}}},
        {'$project': {'product_id': 1, 'rig_id': 1, 'rig_number': 1, 'sku': 1, 'product_name': 1, 'unit': 1, 'event_at': 1,
                      'issued': {'$cond': [{'$and': [{'$eq': ['$type', 'request_take']}, {'$lt': ['$delta', 0]}]}, {'$multiply': ['$delta', -1]}, 0]},
                      'returned': {'$cond': [{'$and': [{'$eq': ['$type', 'request_return']}, {'$gt': ['$delta', 0]}]}, '$delta', 0]}}},
    ]
    request_pipeline = [
        {'$match': {**match, 'status': 'approved', 'type': {'$in': ['take', 'return']}}},
        {'$set': {'event_at': {'$convert': {'input': '$decided_at', 'to': 'date', 'onError': None, 'onNull': None}}}},
        {'$match': {'event_at': {'$gte': lower, '$lt': upper}}},
        {'$unwind': '$items'},
        {'$project': {'_id': 0, 'product_id': '$items.product_id', 'rig_id': 1, 'rig_number': 1, 'sku': '$items.sku', 'product_name': '$items.name', 'unit': '$items.unit', 'event_at': 1,
                      'issued': {'$cond': [{'$eq': ['$type', 'take']}, '$items.qty', 0]},
                      'returned': {'$cond': [{'$eq': ['$type', 'return']}, '$items.qty', 0]}}},
    ]
    order_pipeline = [
        {'$match': {**match, 'recipient_type': 'rig', 'status': {'$in': ['dispatched', 'completed']}}},
        {'$set': {'event_at': {'$convert': {'input': '$dispatched_at', 'to': 'date', 'onError': None, 'onNull': None}}}},
        {'$match': {'event_at': {'$gte': lower, '$lt': upper}}},
        {'$unwind': '$items'},
        {'$project': {'_id': 0, 'product_id': '$items.product_id', 'rig_id': 1, 'rig_number': 1, 'sku': '$items.sku', 'product_name': '$items.name', 'unit': '$items.unit', 'event_at': 1, 'issued': '$items.qty', 'returned': {'$literal': 0}}},
    ]
    pipeline += [{'$unionWith': {'coll': 'stock_requests', 'pipeline': request_pipeline}}, {'$unionWith': {'coll': 'orders', 'pipeline': order_pipeline}},
                 {'$match': {'$or': [{'issued': {'$gt': 0}}, {'returned': {'$gt': 0}}]}},
                 {'$group': {'_id': {'product': '$product_id', 'rig': '$rig_id', 'number': '$rig_number', 'unit': '$unit', 'bucket': {'$dateToString': {'format': fmt, 'date': '$event_at', 'timezone': 'Australia/Brisbane'}}}, 'issued': {'$sum': '$issued'}, 'returned': {'$sum': '$returned'}, 'lines': {'$sum': 1}, 'sku': {'$first': '$sku'}, 'name': {'$first': '$product_name'}}},
                 {'$limit': 20001}]
    return pipeline
